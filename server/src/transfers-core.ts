// Pure helpers for transfers between customers: no database access, so they are unit-tested.
import { createHash, randomBytes } from "node:crypto";
import type { KnownError } from "./payments-core.js";

export const maxTransferAmountTnd = 10000;

/** Luhn check digit for a string of digits (the digit to append). */
export function luhnCheckDigit(payload: string): number {
  let sum = 0;
  // From the right, the first payload digit is doubled (it becomes the second once the check digit is appended).
  for (let index = 0; index < payload.length; index += 1) {
    let digit = Number(payload[payload.length - 1 - index]);
    if (index % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return (10 - (sum % 10)) % 10;
}

/** Keeps digits only, so "4821 7390 10" and "4821739010" match. Other characters are kept out by isValidAccountNumber. */
export function normalizeAccountNumber(value: string): string {
  return value.replace(/\s+/g, "");
}

/** 10 digits, first one not 0, last one the Luhn check digit. Spaces are allowed. */
export function isValidAccountNumber(value: string): boolean {
  const digits = normalizeAccountNumber(value);
  if (!/^[1-9]\d{9}$/.test(digits)) return false;
  return luhnCheckDigit(digits.slice(0, 9)) === Number(digits[9]);
}

/** "4821739010" → "4821 7390 10". */
export function formatAccountNumber(value: string): string {
  const digits = normalizeAccountNumber(value);
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`.trim();
}

/** A positive amount in TND with at most 3 decimals and at most 10 000. A comma is accepted as decimal mark. */
export function parseAmountTnd(value: unknown): number | null {
  let text: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    text = String(value);
  } else if (typeof value === "string") {
    text = value.trim().replace(",", ".");
  } else {
    return null;
  }
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const amount = Number(text);
  if (amount <= 0 || amount > maxTransferAmountTnd) return null;
  return amount;
}

/** What is left of today's limit, never below 0, rounded to the millime. */
export function remainingToday(limitTnd: number, sentTodayTnd: number): number {
  return Math.max(0, Math.round((limitTnd - sentTodayTnd) * 1000) / 1000);
}

/** "Sami B.": first name and last-name initial, never the full name. */
export function shortName(firstName: string | null | undefined, lastName: string | null | undefined): string {
  const first = firstName?.trim();
  const initial = lastName?.trim().charAt(0).toLocaleUpperCase();
  if (!first) return "Client MARCHA";
  return initial ? `${first} ${initial}.` : first;
}

/** Database errors raised by wallet_transfer, as HTTP answers. First match wins. */
export const transferErrors: KnownError[] = [
  { code: "TOKEN_INVALID", status: 404, message: "This transfer link is not valid." },
  { code: "TOKEN_USED", status: 409, message: "This transfer link was already used." },
  { code: "TOKEN_EXPIRED", status: 409, message: "This transfer link has expired." },
  { code: "RECIPIENT_NOT_FOUND", status: 404, message: "No account has this number." },
  { code: "RECIPIENT_INACTIVE", status: 409, message: "This account cannot receive credit." },
  { code: "CANNOT_SEND_SELF", status: 409, message: "You cannot send credit to yourself." },
  { code: "AMOUNT_MISMATCH", status: 409, message: "The amount does not match the requested amount." },
  { code: "INVALID_AMOUNT", status: 400, message: "This amount is not valid." },
  { code: "TRANSFERS_DISABLED", status: 403, message: "Sending credit is blocked on this account." },
  { code: "DAILY_LIMIT", status: 409, message: "This send is above your daily limit." },
  { code: "INSUFFICIENT_BALANCE", status: 409, message: "Your credit is not enough to send this amount." },
];

export function matchTransferError(message: string): KnownError | undefined {
  return transferErrors.find((entry) => message.includes(entry.code));
}

/** 32 random bytes, base64url (43 characters). */
export function generateTransferToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashTransferToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type OriginConfig = { CLIENT_ORIGIN: string; VERCEL_PROJECT_PRODUCTION_URL?: string; isProduction: boolean };

/** The public site address used in NFC / QR links: CLIENT_ORIGIN, unless it is still localhost in production. */
export function publicOrigin(config: OriginConfig): string {
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(config.CLIENT_ORIGIN);
  if (config.isProduction && isLocal && config.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${config.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  }
  return config.CLIENT_ORIGIN.replace(/\/$/, "");
}

export function publicReceiveUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/recevoir/${token}`;
}

/** In a transfer, the id of the person who is not userId. */
export function transferCounterpartId(transfer: { senderUserId: string; recipientUserId: string }, userId: string): string {
  return transfer.senderUserId === userId ? transfer.recipientUserId : transfer.senderUserId;
}

/** "à Sami B. · Merci" / "de Karim T.", shown in history and on receipts. */
export function transferDescription(type: string, counterpartName: string | null, note: string | null): string | null {
  if (!counterpartName) return null;
  const who = `${type === "transfer_out" ? "à" : "de"} ${counterpartName}`;
  return note ? `${who} · ${note}` : who;
}

/** An admin-chosen daily send limit: 0 (sends blocked) to 10 000 TND, at most 3 decimals. */
export function parseDailyLimitTnd(value: unknown): number | null {
  if (value === 0 || (typeof value === "string" && /^\s*0+([.,]0{1,3})?\s*$/.test(value))) return 0;
  return parseAmountTnd(value);
}

type ReceiveTokenRow = { id: string; amountTnd: number | string | null; expiresAt: string };

/**
 * Unused receive tokens a new one replaces: expired ones, and live ones asking another amount.
 * A routine renewal (same amount) leaves the live token valid until it expires, so a sender who
 * already read it can finish the send.
 */
export function receiveTokensToReplace(existing: ReceiveTokenRow[], newAmountTnd: number | null, now: number): string[] {
  const millimes = (amount: number | string | null) => (amount === null ? null : Math.round(Number(amount) * 1000));
  const wanted = millimes(newAmountTnd);
  return existing
    .filter((row) => Date.parse(row.expiresAt) <= now || millimes(row.amountTnd) !== wanted)
    .map((row) => row.id);
}
