// What the server's GET /api/app/latest says, and what it means for the installed app.

export const APK_ABIS = ["arm64-v8a", "armeabi-v7a"] as const;
export type ApkAbi = (typeof APK_ABIS)[number];
export type ApkFile = { url: string; sha256: string; sizeBytes: number };

export type LatestRelease = {
  versionCode: number;
  versionName: string;
  minVersionCode: number | null;
  notes: string | null;
  apks: Partial<Record<ApkAbi, ApkFile>>;
};

export type UpdateStatus = "none" | "available" | "required";

export function updateStatus(installedVersionCode: number | null, latest: LatestRelease | null): UpdateStatus {
  if (installedVersionCode === null || !latest || installedVersionCode >= latest.versionCode) return "none";
  if (latest.minVersionCode !== null && installedVersionCode < latest.minVersionCode) return "required";
  return "available";
}

/** The APK this phone can run, preferring 64-bit. */
export function pickApk(latest: LatestRelease, supportedAbis: readonly string[]): ApkFile | null {
  for (const abi of APK_ABIS) {
    const apk = latest.apks[abi];
    if (apk && supportedAbis.includes(abi)) return apk;
  }
  return null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isPositiveInteger = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

function parseApk(value: unknown): ApkFile | null {
  if (!isRecord(value)) return null;
  const { url, sha256, sizeBytes } = value;
  if (typeof url !== "string" || !url.startsWith("https://")) return null;
  if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  if (!isPositiveInteger(sizeBytes)) return null;
  return { url, sha256, sizeBytes };
}

/** Null for anything that is not a well-formed release (the app then offers no update). */
export function parseLatest(value: unknown): LatestRelease | null {
  if (!isRecord(value) || !isPositiveInteger(value.versionCode) || typeof value.versionName !== "string") return null;
  if (value.minVersionCode !== null && !isPositiveInteger(value.minVersionCode)) return null;
  if (!isRecord(value.apks)) return null;
  const apks: LatestRelease["apks"] = {};
  for (const abi of APK_ABIS) {
    if (value.apks[abi] === undefined) continue;
    const apk = parseApk(value.apks[abi]);
    if (!apk) return null;
    apks[abi] = apk;
  }
  return {
    versionCode: value.versionCode,
    versionName: value.versionName,
    minVersionCode: value.minVersionCode,
    notes: typeof value.notes === "string" && value.notes ? value.notes : null,
    apks,
  };
}
