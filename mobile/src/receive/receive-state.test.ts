import type { WalletTransaction } from "@/api/types";
import { incomingMessage, newIncoming, renewDelayMs } from "./receive-state";

const row = (id: string, type: string, amountTnd: number, counterpartName: string | null = null): WalletTransaction => ({
  id, type, amountTnd, balanceAfterTnd: 0, reference: null, createdAt: "2026-12-22T10:00:00.000Z", counterpartName,
});

describe("renewDelayMs", () => {
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  test("renews 15 seconds before the token expires", () => {
    expect(renewDelayMs("2026-12-22T10:02:00.000Z", now)).toBe(105_000);
  });
  test("renews at once when less than 15 seconds are left or the token already expired", () => {
    expect(renewDelayMs("2026-12-22T10:00:10.000Z", now)).toBe(0);
    expect(renewDelayMs("2026-12-22T09:59:00.000Z", now)).toBe(0);
  });
});

describe("newIncoming", () => {
  const before = [row("t1", "transfer_in", 5), row("p1", "pos_payment", -3)];
  test("nothing is new on the first load", () => {
    expect(newIncoming(null, before)).toEqual([]);
  });
  test("returns only transfers in that were not there before", () => {
    const after = [row("t2", "transfer_in", 10, "Sami B."), row("r1", "recharge", 20), ...before];
    expect(newIncoming(before.map((item) => item.id), after).map((item) => item.id)).toEqual(["t2"]);
  });
});

describe("incomingMessage", () => {
  test("names the sender when known", () => {
    expect(incomingMessage(row("t2", "transfer_in", 10, "Sami B."))).toBe("+10,000 DT de Sami B.");
  });
  test("falls back when the sender is unknown", () => {
    expect(incomingMessage(row("t3", "transfer_in", 2.5))).toBe("+2,500 DT reçus");
  });
});
