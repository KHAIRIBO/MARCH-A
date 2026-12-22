import { act, render } from "@testing-library/react-native";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { useAppActive } from "@/hooks/use-app-active";
import { setPayBadge } from "@/nfc/nfc";
import { usePayBadge } from "./use-pay-badge";

jest.mock("@/auth/session", () => ({ useSession: jest.fn() }));
jest.mock("@/hooks/use-app-active", () => ({ useAppActive: jest.fn(() => true) }));
jest.mock("@/nfc/nfc", () => ({ setPayBadge: jest.fn() }));
jest.mock("@/config", () => ({ apiUrl: "https://marchea-black.vercel.app" }));

const mockedSession = jest.mocked(useSession);
const mockedActive = jest.mocked(useAppActive);
const badge = jest.mocked(setPayBadge);

function session(status: string, roles: string[] = [], get: jest.Mock = jest.fn(async () => ({ token: "t", path: "/payer/e/payPointToken_abcdefghijklmnop" }))) {
  mockedSession.mockReturnValue({ status, user: status === "signedIn" ? { roles } : null, api: { get } } as never);
  return get;
}

function Probe() {
  usePayBadge();
  return null;
}

beforeEach(() => {
  badge.mockClear();
  mockedActive.mockReturnValue(true);
});

it("turns an employee's phone into their pay badge", async () => {
  const get = session("signedIn", ["employee"]);
  await render(<Probe />);
  await act(async () => {});
  expect(get).toHaveBeenCalledWith("/api/employee/pay-point");
  expect(badge).toHaveBeenLastCalledWith("https://marchea-black.vercel.app/payer/e/payPointToken_abcdefghijklmnop");
});

it("clears the badge on sign-out and for a customer account", async () => {
  session("signedOut");
  const view = await render(<Probe />);
  expect(badge).toHaveBeenLastCalledWith(null);
  badge.mockClear();
  const get = session("signedIn", ["customer"]);
  await view.rerender(<Probe />);
  expect(badge).toHaveBeenLastCalledWith(null);
  expect(get).not.toHaveBeenCalled();
});

it("keeps the last badge while the session is loading or offline", async () => {
  session("loading", []);
  const view = await render(<Probe />);
  session("offline", []);
  await view.rerender(<Probe />);
  expect(badge).not.toHaveBeenCalled();
});

it("clears the badge when the server refuses the pay point, keeps it on a network error", async () => {
  session("signedIn", ["employee"], jest.fn(async () => { throw new ApiError(403, "FORBIDDEN", "no"); }));
  await render(<Probe />);
  await act(async () => {});
  expect(badge).toHaveBeenLastCalledWith(null);
  badge.mockClear();
  session("signedIn", ["admin"], jest.fn(async () => { throw new TypeError("Network request failed"); }));
  await render(<Probe />);
  await act(async () => {});
  expect(badge).not.toHaveBeenCalled();
});

it("refreshes the badge on each return to the app", async () => {
  const get = session("signedIn", ["employee"]);
  const view = await render(<Probe />);
  await act(async () => {});
  mockedActive.mockReturnValue(false);
  await view.rerender(<Probe />);
  mockedActive.mockReturnValue(true);
  await view.rerender(<Probe />);
  await act(async () => {});
  expect(get).toHaveBeenCalledTimes(2);
});
