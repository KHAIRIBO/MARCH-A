import { act, render, screen } from "@testing-library/react-native";
import { QrScanner } from "./qr-scanner";

let mockFocused = true;
let mockScan: ((event: { data: string }) => void) | undefined;

jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock("@/config", () => ({ linkHosts: ["marcha.tn"] }));
jest.mock("expo-camera", () => {
  const { View } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    CameraView: (props: { onBarcodeScanned?: (event: { data: string }) => void }) => {
      mockScan = props.onBarcodeScanned;
      return <View testID="camera" />;
    },
    useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()],
  };
});

const link = "https://marcha.tn/recevoir/tok_receive_token_000000000001";

beforeEach(() => {
  mockFocused = true;
  mockScan = undefined;
});

test("turns the camera off while another screen is on top", async () => {
  const view = await render(<QrScanner onLink={jest.fn()} />);
  expect(screen.queryByTestId("camera")).not.toBeNull();
  mockFocused = false;
  await view.rerender(<QrScanner onLink={jest.fn()} />);
  expect(screen.queryByTestId("camera")).toBeNull();
});

test("reports one link per visit and scans again after coming back", async () => {
  const onLink = jest.fn();
  const view = await render(<QrScanner onLink={onLink} />);
  await act(() => { mockScan?.({ data: link }); mockScan?.({ data: link }); });
  expect(onLink).toHaveBeenCalledTimes(1);

  mockFocused = false;
  await view.rerender(<QrScanner onLink={onLink} />);
  mockFocused = true;
  await view.rerender(<QrScanner onLink={onLink} />);
  await act(() => { mockScan?.({ data: link }); });
  expect(onLink).toHaveBeenCalledTimes(2);
  expect(onLink).toHaveBeenLastCalledWith({ kind: "receive", token: "tok_receive_token_000000000001" });
});
