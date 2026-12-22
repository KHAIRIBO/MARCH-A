// Receive screen rules: when to renew the 2-minute token, and which wallet rows are newly received credit.
import type { WalletTransaction } from "@/api/types";
import { formatTnd } from "@/lib/money";

const renewBeforeMs = 15_000;

/** Milliseconds until a fresh token is needed: 15 s before expiry, never negative. */
export function renewDelayMs(expiresAt: string, now: number): number {
  return Math.max(0, Date.parse(expiresAt) - now - renewBeforeMs);
}

/** Transfers in that appeared since the previous load; none on the first load (previousIds null). */
export function newIncoming(previousIds: string[] | null, transactions: WalletTransaction[]): WalletTransaction[] {
  if (!previousIds) return [];
  const seen = new Set(previousIds);
  return transactions.filter((item) => item.type === "transfer_in" && !seen.has(item.id));
}

/** "+10,000 DT de Sami B." */
export function incomingMessage(item: WalletTransaction): string {
  const amount = `+${formatTnd(Math.abs(item.amountTnd))}`;
  return item.counterpartName ? `${amount} de ${item.counterpartName}` : `${amount} reçus`;
}
