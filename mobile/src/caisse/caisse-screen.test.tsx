import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { formatTnd } from "@/lib/money";
import { startEmulation, stopEmulation } from "@/nfc/nfc";
import { CaisseScreen } from "./caisse-screen";

const token = "payPointToken_abcdefghijklmnop";
const mockApi = { get: jest.fn(), post: jest.fn() };
let mockStatus = "pending";

jest.mock("@/auth/session", () => ({ useSession: () => ({ api: mockApi, user: { firstName: "Amel", roles: ["employee"] } }) }));
jest.mock("@/config", () => ({ apiUrl: "https://marchea-black.vercel.app" }));
jest.mock("@/nfc/nfc", () => ({ startEmulation: jest.fn(async () => undefined), stopEmulation: jest.fn(async () => undefined) }));
jest.mock("@/hooks/use-nfc", () => ({ useNfcAvailability: () => ({ availability: "ready", epoch: 1, refresh: jest.fn() }) }));
jest.mock("@/hooks/use-app-active", () => ({ useAppActive: () => true }));
jest.mock("expo-router", () => ({ useIsFocused: () => true, router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Success: "success", Error: "error" } }));
jest.mock("react-native-qrcode-svg", () => {
  const { View } = jest.requireActual("react-native");
  return function QRCode() {
    return <View testID="qr" />;
  };
});

const sale = (status: string) => ({
  request: { id: "req-1", amountTnd: 12, description: null, status, expired: false, expiresAt: "2099-01-01T00:00:00Z", payerFirstName: status === "paid" ? "Sana" : null },
});

beforeEach(() => {
  jest.useFakeTimers();
  mockStatus = "pending";
  mockApi.get.mockReset().mockImplementation(async (path: string) => {
    if (path === "/api/employee/pay-point") return { token, path: `/payer/e/${token}` };
    if (path === "/api/employee/payment-requests/req-1") return sale(mockStatus);
    throw new Error(`unexpected GET ${path}`);
  });
  mockApi.post.mockReset().mockImplementation(async (path: string) => {
    if (path === "/api/employee/payment-requests") return sale("pending");
    if (path === "/api/employee/payment-requests/req-1/cancel") return sale("cancelled");
    throw new Error(`unexpected POST ${path}`);
  });
  jest.mocked(startEmulation).mockClear();
  jest.mocked(stopEmulation).mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

async function charge12() {
  await render(<CaisseScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "1" }));
  await fireEvent.press(screen.getByRole("button", { name: "2" }));
  await fireEvent.press(screen.getByRole("button", { name: `Encaisser ${formatTnd(12)}` }));
}

test("charging sends the amount and the phone answers NFC with the till's link", async () => {
  await charge12();
  expect(mockApi.post).toHaveBeenCalledWith("/api/employee/payment-requests", { amountTnd: 12 });
  expect(screen.getByText("Approchez le téléphone du client")).toBeTruthy();
  expect(screen.getByText(formatTnd(12))).toBeTruthy();
  expect(startEmulation).toHaveBeenCalledWith(`https://marchea-black.vercel.app/payer/e/${token}`);
});

test("the phone does not answer NFC before an amount is waiting", async () => {
  await render(<CaisseScreen />);
  await act(async () => {
    jest.advanceTimersByTime(3000);
  });
  expect(startEmulation).not.toHaveBeenCalled();
});

test("when the customer pays, the till shows it and thanks them", async () => {
  await charge12();
  mockStatus = "paid";
  await act(async () => {
    jest.advanceTimersByTime(1600);
  });
  expect(screen.getByText("Paiement accepté")).toBeTruthy();
  expect(screen.getByText("Merci Sana")).toBeTruthy();
  expect(stopEmulation).toHaveBeenCalled();
});

test("cancel stops the NFC and goes back to the keypad", async () => {
  await charge12();
  await fireEvent.press(screen.getByRole("button", { name: "Annuler" }));
  expect(mockApi.post).toHaveBeenCalledWith("/api/employee/payment-requests/req-1/cancel");
  expect(stopEmulation).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /^Encaisser/ })).toBeTruthy();
});
