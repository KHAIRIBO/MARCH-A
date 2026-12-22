// Publishes a new Android wallet version to Supabase Storage (bucket "app"):
//   npm run app:publish -- --version-code 3 --version-name 1.1.0 --arm64 a.apk --armv7 b.apk [--min 2] [--notes "…"]
// The APKs go first, latest.json last, so the app never sees a version whose files are missing.
import { createHash } from "node:crypto";
import fs from "node:fs";
import { parseArgs } from "node:util";
import { APP_BUCKET, MANIFEST_PATH, parseManifest, type ApkAbi } from "./app-updates.js";
import { supabase } from "./database.js";

const { values } = parseArgs({
  options: {
    "version-code": { type: "string" },
    "version-name": { type: "string" },
    arm64: { type: "string" },
    armv7: { type: "string" },
    min: { type: "string" },
    notes: { type: "string" },
  },
});

const versionCode = Number(values["version-code"]);
const files: [ApkAbi, string | undefined][] = [["arm64-v8a", values.arm64], ["armeabi-v7a", values.armv7]];
const storage = supabase.storage.from(APP_BUCKET);
const apks: Partial<Record<ApkAbi, { path: string; sha256: string; sizeBytes: number }>> = {};

for (const [abi, file] of files) {
  if (!file) continue;
  const bytes = fs.readFileSync(file);
  if (bytes.subarray(0, 2).toString("latin1") !== "PK") throw new Error(`${file} n’est pas un APK.`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // The fingerprint in the name gives every new file its own address, so a year-long CDN cache never serves an old one.
  const path = `releases/marcha-wallet-${versionCode}-${abi}-${sha256.slice(0, 12)}.apk`;
  apks[abi] = { path, sha256, sizeBytes: bytes.length };
}

// Checked before anything is uploaded.
const manifest = parseManifest({
  versionCode,
  versionName: values["version-name"],
  ...(values.min ? { minVersionCode: Number(values.min) } : {}),
  ...(values.notes ? { notes: values.notes } : {}),
  apks,
});

for (const [abi, file] of files) {
  const apk = manifest.apks[abi];
  if (!file || !apk) continue;
  console.log(`Envoi ${abi} (${(apk.sizeBytes / 1_048_576).toFixed(1)} Mo)…`);
  const { error } = await storage.upload(apk.path, fs.readFileSync(file), {
    contentType: "application/vnd.android.package-archive",
    cacheControl: "31536000",
    upsert: true,
  });
  if (error) throw new Error(`Envoi de ${abi} impossible : ${error.message}`);
}

const { error } = await storage.upload(MANIFEST_PATH, JSON.stringify(manifest, null, 2), {
  contentType: "application/json",
  cacheControl: "60",
  upsert: true,
});
if (error) throw new Error(`Envoi de ${MANIFEST_PATH} impossible : ${error.message}`);
console.log(`Version ${manifest.versionName} (${manifest.versionCode}) publiée.`);
