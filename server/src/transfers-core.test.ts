import assert from "node:assert/strict";
import test from "node:test";
import {
  receiveTokensToReplace,
  formatAccountNumber,
  generateTransferToken,
  hashTransferToken,
  isValidAccountNumber,
  luhnCheckDigit,
  matchTransferError,
  publicOrigin,
  transferCounterpartId,
  transferDescription,
  publicReceiveUrl,
  normalizeAccountNumber,
  parseAmountTnd,
  parseDailyLimitTnd,
  remainingToday,
  shortName,
} from "./transfers-core.js";

test("Luhn account numbers", () => {
  assert.equal(luhnCheckDigit("482173901"), 0);
  assert.equal(isValidAccountNumber("4821 7390 10"), true);
  assert.equal(isValidAccountNumber("4821739015"), false); // wrong check digit
  assert.equal(isValidAccountNumber("0821739010"), false); // leading zero
  assert.equal(isValidAccountNumber("482173901"), false); // 9 digits
  assert.equal(isValidAccountNumber("4821-7390-1a"), false);
  assert.equal(normalizeAccountNumber(" 4821 7390 10 "), "4821739010");
  assert.equal(formatAccountNumber("4821739010"), "4821 7390 10");
});

test("amounts accept a comma and at most 3 decimals", () => {
  assert.equal(parseAmountTnd("10,5"), 10.5);
  assert.equal(parseAmountTnd(" 7.25 "), 7.25);
  assert.equal(parseAmountTnd(12.345), 12.345);
  assert.equal(parseAmountTnd(10000), 10000);
  for (const bad of ["10.5555", "-3", "0", "", "abc", "1e3", 10001, null, undefined, Number.NaN, 0.0001]) {
    assert.equal(parseAmountTnd(bad), null, `should refuse ${String(bad)}`);
  }
});

test("remaining amount for today is never negative", () => {
  assert.equal(remainingToday(100, 40), 60);
  assert.equal(remainingToday(50, 80), 0);
  assert.equal(remainingToday(0, 0), 0);
  assert.equal(remainingToday(100, 33.333), 66.667);
});

test("short name shows first name and last-name initial only", () => {
  assert.equal(shortName("Sami", "Ben Ali"), "Sami B.");
  assert.equal(shortName("Sami", null), "Sami");
  assert.equal(shortName(null, null), "Client MARCHA");
});

test("transfer errors map to HTTP answers", () => {
  const expected = [
    ["TOKEN_EXPIRED", 409], ["TOKEN_USED", 409], ["TOKEN_INVALID", 404], ["RECIPIENT_NOT_FOUND", 404],
    ["CANNOT_SEND_SELF", 409], ["AMOUNT_MISMATCH", 409], ["DAILY_LIMIT", 409], ["TRANSFERS_DISABLED", 403],
    ["RECIPIENT_INACTIVE", 409], ["INSUFFICIENT_BALANCE", 409], ["INVALID_AMOUNT", 400],
  ] as const;
  for (const [code, status] of expected) {
    const match = matchTransferError(`ERROR: ${code}`);
    assert.deepEqual([match?.code, match?.status], [code, status]);
  }
  assert.equal(matchTransferError("something else"), undefined);
});

test("transfer tokens are url-safe and hashed consistently", () => {
  const token = generateTransferToken();
  assert.match(token, /^[A-Za-z0-9_-]{24,64}$/);
  assert.notEqual(token, generateTransferToken());
  assert.equal(hashTransferToken(token), hashTransferToken(token));
  assert.match(hashTransferToken(token), /^[0-9a-f]{64}$/);
});

test("receive links use the public site origin", () => {
  assert.equal(publicReceiveUrl("https://marcha.tn", "abc"), "https://marcha.tn/recevoir/abc");
  assert.equal(publicReceiveUrl("https://marcha.tn/", "abc"), "https://marcha.tn/recevoir/abc");
  assert.equal(publicOrigin({ CLIENT_ORIGIN: "http://localhost:5173", VERCEL_PROJECT_PRODUCTION_URL: "marcha.vercel.app", isProduction: true }), "https://marcha.vercel.app");
  assert.equal(publicOrigin({ CLIENT_ORIGIN: "http://localhost:5173", VERCEL_PROJECT_PRODUCTION_URL: "marcha.vercel.app", isProduction: false }), "http://localhost:5173");
  assert.equal(publicOrigin({ CLIENT_ORIGIN: "https://marcha.tn", isProduction: true }), "https://marcha.tn");
});

test("transfer history shows the other person", () => {
  const transfer = { senderUserId: "a", recipientUserId: "b" };
  assert.equal(transferCounterpartId(transfer, "a"), "b");
  assert.equal(transferCounterpartId(transfer, "b"), "a");
  assert.equal(transferDescription("transfer_out", "Sami B.", "Merci"), "à Sami B. · Merci");
  assert.equal(transferDescription("transfer_in", "Karim T.", null), "de Karim T.");
  assert.equal(transferDescription("transfer_in", null, null), null);
});

test("admin daily limit accepts 0 to 10 000 with at most 3 decimals", () => {
  assert.equal(parseDailyLimitTnd(0), 0);
  assert.equal(parseDailyLimitTnd("0"), 0);
  assert.equal(parseDailyLimitTnd(100), 100);
  assert.equal(parseDailyLimitTnd("250,5"), 250.5);
  assert.equal(parseDailyLimitTnd(10000), 10000);
  for (const bad of [-1, 10000.001, "1.2345", "", null, "abc"]) assert.equal(parseDailyLimitTnd(bad), null, `should refuse ${String(bad)}`);
});

test("a new receive token replaces only expired tokens and tokens asking another amount", () => {
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  const existing = [
    { id: "live-same", amountTnd: null, expiresAt: "2026-12-22T10:01:00.000Z" },
    { id: "expired", amountTnd: null, expiresAt: "2026-12-22T09:59:59.000Z" },
    { id: "live-other-amount", amountTnd: 10, expiresAt: "2026-12-22T10:01:30.000Z" },
  ];
  // Routine renewal (same amount): a sender who already read the live token can still use it.
  assert.deepEqual(receiveTokensToReplace(existing, null, now), ["expired", "live-other-amount"]);
  // The receiver asked for 10 DT: tokens without that amount stop working.
  assert.deepEqual(receiveTokensToReplace(existing, 10, now), ["live-same", "expired"]);
  assert.deepEqual(receiveTokensToReplace([{ id: "same-10", amountTnd: 10.0, expiresAt: "2026-12-22T10:01:00.000Z" }], 10, now), []);
});
