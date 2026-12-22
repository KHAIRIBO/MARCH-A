import assert from "node:assert/strict";
import test from "node:test";
import { cachedLatest, latestRelease, parseManifest } from "./app-updates.js";

const sha = "a".repeat(64);
const manifest = {
  versionCode: 3,
  versionName: "1.1.0",
  minVersionCode: 2,
  notes: "Mise à jour depuis l'app.",
  apks: {
    "arm64-v8a": { path: "releases/marcha-wallet-3-arm64-v8a.apk", sha256: sha, sizeBytes: 27855652 },
    "armeabi-v7a": { path: "releases/marcha-wallet-3-armeabi-v7a.apk", sha256: "b".repeat(64), sizeBytes: 26499938 },
  },
};
const publicUrl = (path: string) => `https://project.supabase.co/storage/v1/object/public/app/${path}`;

test("the latest release gives each APK's public address, fingerprint and size", () => {
  const release = latestRelease(parseManifest(manifest), publicUrl);
  assert.equal(release.versionCode, 3);
  assert.equal(release.versionName, "1.1.0");
  assert.equal(release.minVersionCode, 2);
  assert.deepEqual(release.apks["arm64-v8a"], { url: publicUrl("releases/marcha-wallet-3-arm64-v8a.apk"), sha256: sha, sizeBytes: 27855652 });
});

test("without a minimum version, nothing is forced", () => {
  const { minVersionCode, ...rest } = manifest;
  assert.equal(minVersionCode, 2);
  assert.equal(latestRelease(parseManifest(rest), publicUrl).minVersionCode, null);
});

test("a manifest pointing outside releases/ or with a bad fingerprint is refused", () => {
  const outside = { ...manifest, apks: { "arm64-v8a": { ...manifest.apks["arm64-v8a"], path: "../secret.apk" } } };
  const badSha = { ...manifest, apks: { "arm64-v8a": { ...manifest.apks["arm64-v8a"], sha256: "XYZ" } } };
  const none = { ...manifest, apks: {} };
  assert.throws(() => parseManifest(outside));
  assert.throws(() => parseManifest(badSha));
  assert.throws(() => parseManifest(none));
});

test("the release is read again only after the cache time has passed", async () => {
  let reads = 0;
  let clock = 0;
  const latest = cachedLatest(async () => { reads += 1; return reads; }, 60_000, () => clock);
  assert.equal(await latest(), 1);
  clock = 59_000;
  assert.equal(await latest(), 1);
  clock = 61_000;
  assert.equal(await latest(), 2);
  assert.equal(reads, 2);
});

test("a failed read is not kept, so the next request tries again", async () => {
  let reads = 0;
  const latest = cachedLatest(async () => { reads += 1; if (reads === 1) throw new Error("down"); return "ok"; }, 60_000, () => 0);
  await assert.rejects(latest());
  assert.equal(await latest(), "ok");
});

test("a minimum version above the published version is refused", () => {
  assert.throws(() => parseManifest({ ...manifest, minVersionCode: 4 }));
  assert.equal(parseManifest({ ...manifest, minVersionCode: 3 }).minVersionCode, 3);
});
