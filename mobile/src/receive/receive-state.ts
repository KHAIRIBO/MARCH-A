// Receive screen rules: when to renew the 2-minute token, and which wallet rows are newly received credit.
import type { WalletTransaction } from "@/api/types";
import { formatTnd } from "@/lib/money";

const minimumDelayMs = 10_000;

/**
 * Milliseconds until the next token: halfway through its life. The old token stays valid until it expires,
 * so a sender who read it just before the renewal still has at least half its life to finish.
 * The lifetime comes from the server (expiresInMs) so a phone clock that is off does not matter.
 */
export function renewDelayMs(token: { expiresAt: string; expiresInMs?: number }, now: number): number {
  const lifetime = token.expiresInMs ?? Date.parse(token.expiresAt) - now;
  return Math.max(minimumDelayMs, Math.round(lifetime / 2));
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
