import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  isSuspicious,
  matchPaymentError,
  paymentErrors,
  periodRange,
  receiptReference,
  startOfTunisDay,
  suspiciousFailureCodes,
  tunisDate,
} from "./payments-core.js";

test("Tunis calendar day is used, not the UTC day", () => {
  // 23:30 UTC on 20 Dec is already 00:30 on 21 Dec in Tunis (UTC+1).
  assert.equal(tunisDate(new Date("2026-12-20T23:30:00Z")), "2026-12-21");
  assert.equal(tunisDate(new Date("2026-12-20T22:59:00Z")), "2026-12-20");
  assert.equal(startOfTunisDay("2026-12-21").toISOString(), "2026-12-20T23:00:00.000Z");
});

test("addDays crosses month and year ends", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("finance periods cover whole Tunis days, today included", () => {
  const now = new Date("2026-12-20T10:00:00Z");
  const today = periodRange("today", now);
  assert.equal(today.from.toISOString(), "2026-12-19T23:00:00.000Z");
  assert.equal(today.to.toISOString(), "2026-12-20T23:00:00.000Z");
  assert.equal(today.days, 1);
  assert.equal(periodRange("7d", now).days, 7);
  assert.equal(periodRange("30d", now).days, 30);
  const month = periodRange("month", now);
  assert.equal(month.from.toISOString(), "2026-11-30T23:00:00.000Z");
  assert.equal(month.days, 20);
});

test("database payment errors map to safe HTTP answers", () => {
  assert.deepEqual(
    (({ code, status }) => ({ code, status }))(matchPaymentError("ERROR: P0001: INSUFFICIENT_BALANCE")!),
    { code: "INSUFFICIENT_BALANCE", status: 409 },
  );
  assert.equal(matchPaymentError("PAY_POINT_NOT_FOUND")?.status, 404);
  assert.equal(matchPaymentError("PAY_POINT_INACTIVE")?.code, "PAY_POINT_INACTIVE");
  assert.equal(matchPaymentError("connection reset"), undefined);
  // No message leaks internals: every one is a plain sentence.
  for (const entry of paymentErrors) assert.match(entry.message, /^[A-Z][^{}<>]*\.$/);
});

test("PAY_POINT_NOT_FOUND is not mistaken for PAY_POINT_INACTIVE", () => {
  assert.equal(matchPaymentError("PAY_POINT_NOT_FOUND")?.code, "PAY_POINT_NOT_FOUND");
});

test("suspicious activity starts at five failures", () => {
  assert.equal(isSuspicious(4), false);
  assert.equal(isSuspicious(5), true);
  assert.ok(suspiciousFailureCodes.has("CODE_INVALID"));
  assert.ok(!suspiciousFailureCodes.has("REQUEST_EXPIRED"));
});

test("receipt references are short, stable and uppercase", () => {
  assert.equal(receiptReference("3f9a1c2b-77aa-4e10-9d1e-000000000000"), "MAR-3F9A1C2B");
  assert.equal(receiptReference("3f9a1c2b-77aa-4e10-9d1e-000000000000"), receiptReference("3f9a1c2b-77aa-4e10-9d1e-000000000000"));
});
