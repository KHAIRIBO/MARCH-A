import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import type { InstallerDeps } from "./installer";

const FLAG_GRANT_READ_URI_PERMISSION = 1;

export const nativeInstallerDeps: InstallerDeps = {
  async download(url, onProgress) {
    const destination = new File(Paths.cache, "marcha-wallet-update.apk");
    if (destination.exists) destination.delete();
    const task = File.createDownloadTask(url, destination, {
      onProgress: ({ bytesWritten, totalBytes }) => {
        if (totalBytes > 0) onProgress(Math.min(1, bytesWritten / totalBytes));
      },
    });
    const file = await task.downloadAsync();
    if (!file) throw new Error("Téléchargement interrompu.");
    return { size: file.size, contentUri: file.contentUri, bytes: () => file.bytes(), delete: () => file.delete() };
  },
  async sha256(bytes) {
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  },
  async openInstaller(contentUri) {
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
      type: "application/vnd.android.package-archive",
    });
  },
};
