import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { useAppActive } from "@/hooks/use-app-active";
import { UpdateProvider, useAppUpdate } from "./update-context";
import type { LatestRelease } from "./update-check";

jest.mock("@/hooks/use-app-active", () => ({ useAppActive: jest.fn(() => true) }));
const mockedActive = jest.mocked(useAppActive);

const release: LatestRelease = {
  versionCode: 3,
  versionName: "1.1.0",
  minVersionCode: 2,
  notes: null,
  apks: { "arm64-v8a": { url: "https://x.supabase.co/a.apk", sha256: "a".repeat(64), sizeBytes: 10 } },
};
const arm64 = ["arm64-v8a", "armeabi-v7a"];

function Probe() {
  const { status, release: latest } = useAppUpdate();
  return <Text>{`${status} ${latest?.versionName ?? "-"}`}</Text>;
}

beforeEach(() => mockedActive.mockReturnValue(true));

it("offers the newer version published on the server", async () => {
  await render(<UpdateProvider fetchLatest={async () => release} installed={2} supportedAbis={arm64}><Probe /></UpdateProvider>);
  expect(await screen.findByText("available 1.1.0")).toBeTruthy();
});

it("forces the update below the minimum version", async () => {
  await render(<UpdateProvider fetchLatest={async () => release} installed={1} supportedAbis={arm64}><Probe /></UpdateProvider>);
  expect(await screen.findByText("required 1.1.0")).toBeTruthy();
});

it("offers nothing when no published APK runs on this phone", async () => {
  const fetchLatest = jest.fn(async () => release);
  await render(<UpdateProvider fetchLatest={fetchLatest} installed={1} supportedAbis={["armeabi-v7a"]}><Probe /></UpdateProvider>);
  await act(async () => {});
  expect(fetchLatest).toHaveBeenCalledTimes(1);
  expect(screen.getByText("none -")).toBeTruthy();
});

it("does not ask the server outside the installed Android app", async () => {
  const fetchLatest = jest.fn(async () => release);
  await render(<UpdateProvider fetchLatest={fetchLatest} installed={null} supportedAbis={arm64}><Probe /></UpdateProvider>);
  await act(async () => {});
  expect(fetchLatest).not.toHaveBeenCalled();
});

it("asks again on return to the app only once an hour has passed", async () => {
  let clock = 0;
  const fetchLatest = jest.fn(async () => release);
  const now = () => clock;
  const tree = () => (
    <UpdateProvider fetchLatest={fetchLatest} installed={2} supportedAbis={arm64} now={now}><Probe /></UpdateProvider>
  );
  const view = await render(tree());
  await screen.findByText("available 1.1.0");
  const comeBack = async () => {
    mockedActive.mockReturnValue(false);
    await view.rerender(tree());
    mockedActive.mockReturnValue(true);
    await view.rerender(tree());
  };
  clock = 30 * 60 * 1000;
  await comeBack();
  expect(fetchLatest).toHaveBeenCalledTimes(1);
  clock = 61 * 60 * 1000;
  await comeBack();
  expect(fetchLatest).toHaveBeenCalledTimes(2);
});

it("keeps the answer even if the screen redraws while the server is answering", async () => {
  let answer: (value: LatestRelease) => void = () => {};
  const fetchLatest = () => new Promise<LatestRelease>((resolve) => { answer = resolve; });
  const view = await render(<UpdateProvider fetchLatest={fetchLatest} installed={2} supportedAbis={["arm64-v8a"]}><Probe /></UpdateProvider>);
  await view.rerender(<UpdateProvider fetchLatest={fetchLatest} installed={2} supportedAbis={["arm64-v8a"]}><Probe /></UpdateProvider>);
  await act(async () => answer(release));
  expect(screen.getByText("available 1.1.0")).toBeTruthy();
});
