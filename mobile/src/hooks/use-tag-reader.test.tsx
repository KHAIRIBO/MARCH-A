import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Pressable, Text } from "react-native";
import type { MarchaLink } from "@/lib/links";
import { readMarchaTag, readMarchaTagOnce } from "@/nfc/nfc";
import { useTagReader } from "./use-tag-reader";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});
jest.mock("@/config", () => ({ linkHosts: ["marcha.tn"] }));
jest.mock("@/nfc/nfc", () => {
  class NfcOffError extends Error {}
  return { NfcOffError, nfcNeedsButton: false, readMarchaTag: jest.fn(), readMarchaTagOnce: jest.fn() };
});

const link: MarchaLink = { kind: "pay", token: "abcdefghijklmnopqrstuvwx12" };

function Probe({ manual, onLink }: { manual: boolean; onLink: (link: MarchaLink) => void }) {
  const reader = useTagReader({ enabled: true, epoch: 1, onLink, onOff: jest.fn(), manual });
  useEffect(() => undefined, []);
  return (
    <>
      <Text>{reader.reading ? "reading" : "idle"}</Text>
      <Pressable accessibilityRole="button" onPress={reader.start}><Text>start</Text></Pressable>
    </>
  );
}

beforeEach(() => {
  jest.mocked(readMarchaTag).mockReset();
  jest.mocked(readMarchaTagOnce).mockReset();
});

test("Android: reads as soon as the screen is shown and opens the link", async () => {
  jest.mocked(readMarchaTag).mockResolvedValue(link);
  const onLink = jest.fn();
  await render(<Probe manual={false} onLink={onLink} />);
  await act(async () => undefined);
  expect(readMarchaTag).toHaveBeenCalledTimes(1);
  expect(onLink).toHaveBeenCalledWith(link);
  expect(readMarchaTagOnce).not.toHaveBeenCalled();
});

test("iPhone: nothing is read until the button is pressed, then the link opens", async () => {
  jest.mocked(readMarchaTagOnce).mockResolvedValue(link);
  const onLink = jest.fn();
  await render(<Probe manual onLink={onLink} />);
  await act(async () => undefined);
  expect(readMarchaTagOnce).not.toHaveBeenCalled();
  expect(readMarchaTag).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("start"));
  await act(async () => undefined);
  expect(readMarchaTagOnce).toHaveBeenCalledTimes(1);
  expect(onLink).toHaveBeenCalledWith(link);
});

test("iPhone: a closed sheet goes back to the button without opening anything", async () => {
  jest.mocked(readMarchaTagOnce).mockRejectedValue(new Error("cancelled"));
  const onLink = jest.fn();
  await render(<Probe manual onLink={onLink} />);
  await fireEvent.press(screen.getByText("start"));
  await act(async () => undefined);
  expect(screen.getByText("idle")).toBeTruthy();
  expect(onLink).not.toHaveBeenCalled();
});

test("iPhone: a second press while the sheet is open does not open another one", async () => {
  jest.mocked(readMarchaTagOnce).mockReturnValue(new Promise(() => undefined));
  await render(<Probe manual onLink={jest.fn()} />);
  await fireEvent.press(screen.getByText("start"));
  await fireEvent.press(screen.getByText("start"));
  expect(screen.getByText("reading")).toBeTruthy();
  expect(readMarchaTagOnce).toHaveBeenCalledTimes(1);
});
