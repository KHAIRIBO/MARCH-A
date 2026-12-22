import { installApk, UpdateFileError, type InstallerDeps } from "./installer";

const apk = { url: "https://x.supabase.co/storage/v1/object/public/app/releases/a.apk", sha256: "c".repeat(64), sizeBytes: 3 };

function fakeDeps(overrides: Partial<{ sha256: string; size: number }> = {}) {
  const calls = { deleted: 0, opened: [] as string[], progress: [] as number[] };
  const deps: InstallerDeps = {
    download: async (_url, onProgress) => {
      onProgress(0.5);
      onProgress(1);
      return {
        size: overrides.size ?? 3,
        contentUri: "content://wallet/cache/update.apk",
        bytes: async () => new Uint8Array([1, 2, 3]),
        delete: () => { calls.deleted += 1; },
      };
    },
    sha256: async () => overrides.sha256 ?? "c".repeat(64),
    openInstaller: async (contentUri) => { calls.opened.push(contentUri); },
  };
  return { deps, calls };
}

describe("installApk", () => {
  it("opens Android's installer once the file matches the published fingerprint", async () => {
    const { deps, calls } = fakeDeps();
    await installApk(apk, (value) => calls.progress.push(value), deps);
    expect(calls.progress).toEqual([0.5, 1]);
    expect(calls.opened).toEqual(["content://wallet/cache/update.apk"]);
    expect(calls.deleted).toBe(0);
  });

  it("never installs a file whose fingerprint differs, and throws it away", async () => {
    const { deps, calls } = fakeDeps({ sha256: "d".repeat(64) });
    await expect(installApk(apk, () => {}, deps)).rejects.toBeInstanceOf(UpdateFileError);
    expect(calls.opened).toEqual([]);
    expect(calls.deleted).toBe(1);
  });

  it("never installs a file of the wrong size", async () => {
    const { deps, calls } = fakeDeps({ size: 2 });
    await expect(installApk(apk, () => {}, deps)).rejects.toBeInstanceOf(UpdateFileError);
    expect(calls.opened).toEqual([]);
    expect(calls.deleted).toBe(1);
  });
});
