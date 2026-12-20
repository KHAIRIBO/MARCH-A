import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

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

// ---------------------------------------------------------------------------
// Reversible copy of a code (AES-256-GCM), so an admin can show it again.
// The key never leaves the server; the database holds "v1:iv:tag:data" (base64).
// ---------------------------------------------------------------------------
function codeKey(secret: string): Buffer {
  return createHash("sha256").update(`marcha-recharge-code:${secret}`).digest();
}

export function encryptRechargeCode(code: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", codeKey(secret), iv);
  const data = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

/** Returns null when the value is malformed or was encrypted with another key. */
export function decryptRechargeCode(value: string, secret: string): string | null {
  const [version, iv, tag, data] = value.split(":");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", codeKey(secret), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function isWellFormedRechargeCode(code: string): boolean {
  const normalized = normalizeRechargeCode(code);
  return normalized.length === 12 && [...normalized].every((character) => codeAlphabet.includes(character));
}
