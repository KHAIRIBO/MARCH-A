import type { ApkFile } from "./update-check";

/** The downloaded file does not match what the server published: it is never installed. */
export class UpdateFileError extends Error {}

export type DownloadedFile = {
  size: number | null;
  contentUri: string;
  bytes: () => Promise<Uint8Array>;
  delete: () => void;
};

export type InstallerDeps = {
  download: (url: string, onProgress: (fraction: number) => void) => Promise<DownloadedFile>;
  sha256: (bytes: Uint8Array) => Promise<string>;
  openInstaller: (contentUri: string) => Promise<void>;
};

/** Downloads the APK, checks its size and SHA-256 against the release, then hands it to Android's installer. */
export async function installApk(apk: ApkFile, onProgress: (fraction: number) => void, deps: InstallerDeps): Promise<void> {
  const file = await deps.download(apk.url, onProgress);
  const matches = file.size === apk.sizeBytes && (await deps.sha256(await file.bytes())) === apk.sha256;
  if (!matches) {
    file.delete();
    throw new UpdateFileError("Le fichier téléchargé ne correspond pas à la version publiée.");
  }
  await deps.openInstaller(file.contentUri);
}
