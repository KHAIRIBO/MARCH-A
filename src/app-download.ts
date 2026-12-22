// What the website offers to download: the newest MARCHA Wallet APKs, as /api/app/latest describes them.

export type AppApk = { url: string; sizeBytes: number };
export type AppDownloads = { versionName: string; main: AppApk; legacy: AppApk | null };

function readApk(value: unknown): AppApk | null {
  const apk = value as { url?: unknown; sizeBytes?: unknown } | null;
  if (!apk || typeof apk.url !== "string" || !apk.url.startsWith("https://")) return null;
  if (typeof apk.sizeBytes !== "number" || !(apk.sizeBytes > 0)) return null;
  return { url: apk.url, sizeBytes: apk.sizeBytes };
}

/** The 64-bit APK first (almost every phone); the 32-bit one as a second link when both exist. */
export function appDownloads(release: unknown): AppDownloads | null {
  const data = release as { versionName?: unknown; apks?: Record<string, unknown> } | null;
  if (!data || typeof data.versionName !== "string" || !data.apks || typeof data.apks !== "object") return null;
  const arm64 = readApk(data.apks["arm64-v8a"]);
  const armv7 = readApk(data.apks["armeabi-v7a"]);
  const main = arm64 ?? armv7;
  if (!main) return null;
  return { versionName: data.versionName, main, legacy: arm64 && armv7 ? armv7 : null };
}

export function megabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1_000_000))} Mo`;
}

/** iPhone, iPod or iPad (iPadOS in desktop mode says "Macintosh" but has a touch screen). */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
