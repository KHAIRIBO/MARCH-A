import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { UpdateFileError, type InstallerDeps } from "./installer";
import { UpdateProvider } from "./update-context";
import { UpdateScreen } from "./update-screen";
import type { LatestRelease } from "./update-check";

jest.mock("@/hooks/use-app-active", () => ({ useAppActive: () => true }));
jest.mock("expo-router", () => ({ router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock("./installer-native", () => ({ nativeInstallerDeps: {} }));

const apk = { url: "https://x.supabase.co/a.apk", sha256: "a".repeat(64), sizeBytes: 27_262_976 };
const release: LatestRelease = { versionCode: 3, versionName: "1.1.0", minVersionCode: 2, notes: "Payer plus vite.", apks: { "arm64-v8a": apk } };

function deps(install: InstallerDeps["download"]): InstallerDeps {
  return { download: install, sha256: async () => apk.sha256, openInstaller: jest.fn(async () => undefined) };
}

async function show(installed: number, installerDeps: InstallerDeps, required = false) {
  await render(
    <UpdateProvider fetchLatest={async () => release} installed={installed} supportedAbis={["arm64-v8a"]}>
      <UpdateScreen required={required} installerDeps={installerDeps} />
    </UpdateProvider>,
  );
  await screen.findByText(/1\.1\.0/);
}

const goodFile = { size: apk.sizeBytes, contentUri: "content://update.apk", bytes: async () => new Uint8Array(), delete: jest.fn() };

it("downloads the new version and hands it to Android's installer", async () => {
  const installer = deps(async (_url, onProgress) => { onProgress(0.42); return goodFile; });
  await show(2, installer);
  expect(screen.getByText("Payer plus vite.")).toBeTruthy();
  expect(screen.getByText(/26,0 Mo/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Télécharger et installer" }));
  expect(installer.openInstaller).toHaveBeenCalledWith("content://update.apk");
  expect(await screen.findByText(/confirmer l’installation/)).toBeTruthy();
});

it("shows the progress while downloading", async () => {
  let finish: () => void = () => {};
  const installer = deps((_url, onProgress) => new Promise((resolve) => {
    onProgress(0.42);
    finish = () => resolve(goodFile);
  }));
  await show(2, installer);
  await fireEvent.press(screen.getByRole("button", { name: "Télécharger et installer" }));
  expect(screen.getByText("Téléchargement… 42 %")).toBeTruthy();
  await act(async () => finish());
});

it("says so and offers to try again when the file does not match", async () => {
  const installer = deps(async () => { throw new UpdateFileError("mismatch"); });
  await show(2, installer);
  await fireEvent.press(screen.getByRole("button", { name: "Télécharger et installer" }));
  expect(await screen.findByText(/ne correspond pas à la version publiée/)).toBeTruthy();
  expect(installer.openInstaller).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Télécharger et installer" })).toBeTruthy();
});

it("lets the user put off an optional update, never a required one", async () => {
  await show(2, deps(async () => goodFile));
  await fireEvent.press(screen.getByRole("button", { name: "Plus tard" }));
  expect(router.back).toHaveBeenCalled();
  screen.unmount();
  await show(1, deps(async () => goodFile), true);
  expect(screen.getByText("Mise à jour nécessaire")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Plus tard" })).toBeNull();
});
