import { canSubmit, expiredMessage, isRestartCode, newDraft } from "./send-state";

// jest-expo stubs native modules (hoisted by babel-jest); Node gives the same V4 UUID.
jest.mock("expo-crypto", () => ({ randomUUID: () => (globalThis as unknown as { crypto: { randomUUID(): string } }).crypto.randomUUID() }));

const base = { token: "tok_receive_token_000000000001", method: "nfc" as const, recipientName: "Sami B.", fixedAmountTnd: null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("newDraft", () => {
  test("gives the draft one clientRequestId that canSubmit never changes", () => {
    const draft = newDraft(base);
    expect(draft.clientRequestId).toMatch(uuid);
    const id = draft.clientRequestId;
    canSubmit(draft, "10", 50);
    canSubmit(draft, "70", 50);
    expect(draft.clientRequestId).toBe(id);
  });
  test("a new draft (Recommencer) gets a new id", () => {
    expect(newDraft(base).clientRequestId).not.toBe(newDraft(base).clientRequestId);
  });
});

describe("canSubmit", () => {
  const draft = newDraft(base);
  test("refuses an amount above what is left today", () => {
    expect(canSubmit(draft, "60", 50)).toEqual({ ok: false, reason: "limit" });
  });
  test("accepts a comma decimal", () => {
    expect(canSubmit(draft, "10,5", 50)).toEqual({ ok: true, amount: 10.5 });
  });
  test("accepts exactly what is left", () => {
    expect(canSubmit(draft, "50", 50)).toEqual({ ok: true, amount: 50 });
  });
  test("refuses empty, negative or too precise amounts", () => {
    for (const text of ["", "-3", "10.5555", "abc"]) expect(canSubmit(draft, text, 50)).toEqual({ ok: false, reason: "amount" });
  });
  test("uses the fixed amount of the request, whatever is typed", () => {
    expect(canSubmit(newDraft({ ...base, fixedAmountTnd: 20 }), "25", 50)).toEqual({ ok: true, amount: 20 });
  });
  test("a limit of 0 blocks every send", () => {
    expect(canSubmit(draft, "1", 0)).toEqual({ ok: false, reason: "limit" });
  });
});

describe("restart", () => {
  test("expired, used or replaced tokens send the user back to the choice step", () => {
    expect(["TOKEN_EXPIRED", "TOKEN_USED", "TOKEN_INVALID"].every(isRestartCode)).toBe(true);
    expect(isRestartCode("DAILY_LIMIT")).toBe(false);
    expect(isRestartCode(undefined)).toBe(false);
  });
  test("the expired message fits how the request was made", () => {
    expect(expiredMessage("nfc")).toBe("La demande a expiré, approchez à nouveau les téléphones.");
    expect(expiredMessage("qr")).toBe("Le QR code a expiré, scannez-le à nouveau.");
    expect(expiredMessage("account")).toBe("La demande a expiré, saisissez à nouveau le numéro de compte.");
  });
});
