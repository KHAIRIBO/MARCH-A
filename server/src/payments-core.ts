// Pure helpers for payments: no database access, so they are unit-tested.

export const tunisTimeZone = "Africa/Tunis";

/** Offset of Tunis from UTC in minutes for a given instant (Tunisia has no DST today, but do not assume it). */
function tunisOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tunisTimeZone,
    hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** The calendar date (YYYY-MM-DD) in Tunis for an instant. */
export function tunisDate(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tunisTimeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Start of a Tunis calendar day (YYYY-MM-DD) as a UTC instant. */
export function startOfTunisDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  const guess = new Date(Date.UTC(year, month - 1, date));
  return new Date(guess.getTime() - tunisOffsetMinutes(guess) * 60000);
}

export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

export type FinancePeriod = "today" | "7d" | "30d" | "month";

/** [from, to) in UTC for a reporting period, using Tunis calendar days. */
export function periodRange(period: FinancePeriod, now: Date = new Date()): { from: Date; to: Date; days: number } {
  const today = tunisDate(now);
  const tomorrow = addDays(today, 1);
  let firstDay = today;
  if (period === "7d") firstDay = addDays(today, -6);
  if (period === "30d") firstDay = addDays(today, -29);
  if (period === "month") firstDay = `${today.slice(0, 8)}01`;
  const from = startOfTunisDay(firstDay);
  const to = startOfTunisDay(tomorrow);
  return { from, to, days: Math.round((to.getTime() - from.getTime()) / 86400000) };
}

export type KnownError = { code: string; status: number; message: string };

/** Database errors raised by the payment functions, as HTTP answers. Order matters: first match wins. */
export const paymentErrors: KnownError[] = [
  { code: "PAY_POINT_NOT_FOUND", status: 404, message: "This payment QR code is not valid." },
  { code: "PAY_POINT_INACTIVE", status: 409, message: "This payment QR code is no longer active." },
  { code: "REQUEST_NOT_FOUND", status: 404, message: "This payment no longer exists." },
  { code: "ALREADY_PAID", status: 409, message: "This payment was already made." },
  { code: "REQUEST_CANCELLED", status: 409, message: "The employee cancelled this payment." },
  { code: "REQUEST_EXPIRED", status: 409, message: "This payment has expired. Ask the employee to enter the amount again." },
  { code: "CANNOT_PAY_SELF", status: 409, message: "You cannot pay your own payment request." },
  { code: "ORDER_CANCELLED", status: 409, message: "This order was cancelled." },
  { code: "AMOUNT_MISMATCH", status: 409, message: "The amount no longer matches the order. Ask the employee to start again." },
  { code: "INSUFFICIENT_BALANCE", status: 409, message: "Your credit is not enough to pay this amount." },
  { code: "ALREADY_REFUNDED", status: 409, message: "This payment was already refunded." },
  { code: "REQUEST_NOT_PAID", status: 409, message: "Only paid payments can be refunded." },
  { code: "REFUND_ORDER_BY_CANCELLING", status: 409, message: "Refund an order by cancelling it in Commandes." },
];

export function matchPaymentError(message: string): KnownError | undefined {
  return paymentErrors.find((entry) => message.includes(entry.code));
}

/** Failures that point to guessing or misuse, rather than a normal mistake. */
export const suspiciousFailureCodes = new Set(["CODE_INVALID", "CODE_ALREADY_USED", "CODE_DISABLED", "CANNOT_PAY_SELF", "AMOUNT_MISMATCH", "PAY_POINT_NOT_FOUND",
  "TOKEN_INVALID", "TOKEN_USED", "RECIPIENT_NOT_FOUND", "CANNOT_SEND_SELF"]);

/** True once an account reaches the failure threshold inside the time window. */
export function isSuspicious(recentFailures: number, threshold = 5): boolean {
  return recentFailures >= threshold;
}

/** Short, human-friendly reference shown on receipts, e.g. "MAR-3F9A1C2B". */
export function receiptReference(id: string): string {
  return `MAR-${id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase()}`;
}
