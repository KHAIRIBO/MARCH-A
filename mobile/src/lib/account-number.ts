// Same rules as server/src/transfers-core.ts (copied on purpose: the app and the server build separately).

function luhnCheckDigit(payload: string): number {
  let sum = 0;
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
  return [digits.slice(0, 4), digits.slice(4, 8), digits.slice(8)].filter(Boolean).join(" ");
}

/** While typing: keeps digits only, at most 10, grouped 4 4 2. */
/** The last four digits only, for the home screen, e.g. "•• 5112". */
export function maskedAccountNumber(value: string): string {
  return `•• ${normalizeAccountNumber(value).slice(-4)}`;
}

export function formatAccountNumberInput(text: string): string {
  return formatAccountNumber(text.replace(/\D/g, "").slice(0, 10));
}
