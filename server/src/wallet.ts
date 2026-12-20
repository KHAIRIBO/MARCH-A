import { createHash, randomBytes } from "node:crypto";

// No 0/O or 1/I so codes are easy to read from a printed ticket.
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Returns a code like "K7QM-4XZP-9HTA" (12 random characters, about 60 bits). */
export function generateRechargeCode(): string {
  const bytes = randomBytes(12);
  let raw = "";
  // 256 is a multiple of 32, so every character is equally likely.
  for (const byte of bytes) raw += codeAlphabet[byte % codeAlphabet.length];
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

/** Uppercases and strips spaces/dashes so "k7qm 4xzp-9hta" matches "K7QM-4XZP-9HTA". */
export function normalizeRechargeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRechargeCode(code: string): string {
  return createHash("sha256").update(normalizeRechargeCode(code)).digest("hex");
}

export function isWellFormedRechargeCode(code: string): boolean {
  const normalized = normalizeRechargeCode(code);
  return normalized.length === 12 && [...normalized].every((character) => codeAlphabet.includes(character));
}
