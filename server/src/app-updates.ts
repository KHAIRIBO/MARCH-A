import { z } from "zod";

export const APP_BUCKET = "app";
export const MANIFEST_PATH = "latest.json";
export const APK_ABIS = ["arm64-v8a", "armeabi-v7a"] as const;
export type ApkAbi = (typeof APK_ABIS)[number];

const apkSchema = z.object({
  path: z.string().regex(/^releases\/[A-Za-z0-9._-]+\.apk$/),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  sizeBytes: z.number().int().positive(),
});

const manifestSchema = z.object({
  versionCode: z.number().int().positive(),
  versionName: z.string().trim().min(1).max(40),
  minVersionCode: z.number().int().positive().optional(),
  notes: z.string().trim().max(500).optional(),
  apks: z.object({
    "arm64-v8a": apkSchema.optional(),
    "armeabi-v7a": apkSchema.optional(),
  }).refine((apks) => APK_ABIS.some((abi) => apks[abi]), "Au moins un APK est requis."),
}).refine((manifest) => (manifest.minVersionCode ?? 0) <= manifest.versionCode, "La version minimale dépasse la version publiée.");

export type AppManifest = z.infer<typeof manifestSchema>;

export type LatestRelease = {
  versionCode: number;
  versionName: string;
  minVersionCode: number | null;
  notes: string | null;
  apks: Partial<Record<ApkAbi, { url: string; sha256: string; sizeBytes: number }>>;
};

export function parseManifest(value: unknown): AppManifest {
  return manifestSchema.parse(value);
}

export function latestRelease(manifest: AppManifest, publicUrl: (path: string) => string): LatestRelease {
  const apks: LatestRelease["apks"] = {};
  for (const abi of APK_ABIS) {
    const apk = manifest.apks[abi];
    if (apk) apks[abi] = { url: publicUrl(apk.path), sha256: apk.sha256, sizeBytes: apk.sizeBytes };
  }
  return {
    versionCode: manifest.versionCode,
    versionName: manifest.versionName,
    minVersionCode: manifest.minVersionCode ?? null,
    notes: manifest.notes || null,
    apks,
  };
}

// Keeps the last successful read for ttlMs; a failed read is never kept.
export function cachedLatest<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now): () => Promise<T> {
  let cached: { value: T; at: number } | null = null;
  return async () => {
    if (cached && now() - cached.at < ttlMs) return cached.value;
    const value = await load();
    cached = { value, at: now() };
    return value;
  };
}
