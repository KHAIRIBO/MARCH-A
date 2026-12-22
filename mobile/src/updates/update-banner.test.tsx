import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { UpdateBanner } from "./update-banner";
import { UpdateProvider } from "./update-context";
import type { LatestRelease } from "./update-check";

jest.mock("@/hooks/use-app-active", () => ({ useAppActive: () => true }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const release: LatestRelease = {
  versionCode: 3, versionName: "1.1.0", minVersionCode: null, notes: null,
  apks: { "arm64-v8a": { url: "https://x.supabase.co/a.apk", sha256: "a".repeat(64), sizeBytes: 10 } },
};

it("opens the update screen when a new version is out", async () => {
  await render(<UpdateProvider fetchLatest={async () => release} installed={2} supportedAbis={["arm64-v8a"]}><UpdateBanner /></UpdateProvider>);
  await fireEvent.press(await screen.findByRole("button", { name: "Nouvelle version 1.1.0 disponible. Mettre à jour" }));
  expect(router.push).toHaveBeenCalledWith("/update");
});

it("shows nothing when the app is up to date", async () => {
  await render(<UpdateProvider fetchLatest={async () => release} installed={3} supportedAbis={["arm64-v8a"]}><UpdateBanner /></UpdateProvider>);
  expect(screen.queryByRole("button")).toBeNull();
});
