import type { WalletTransaction } from "@/api/types";

const titles: Record<string, string> = {
  signup_bonus: "Bonus de bienvenue",
  recharge_code: "Recharge par code",
  order_payment: "Paiement de commande",
  order_refund: "Remboursement de commande",
  pos_payment: "Paiement en boutique",
  pos_refund: "Remboursement en boutique",
  transfer_in: "Crédit reçu",
  transfer_out: "Crédit envoyé",
};

export type ActivityLine = { title: string; subtitle: string | null; credit: boolean; kind: string };

/** How one wallet movement reads in the history list. */
export function describeTransaction(transaction: WalletTransaction): ActivityLine {
  const subtitle = transaction.description
    ?? (transaction.type === "recharge_code" ? null : transaction.reference ?? null);
  return {
    title: titles[transaction.type] ?? "Mouvement de crédit",
    subtitle,
    credit: transaction.amountTnd >= 0,
    kind: transaction.type,
  };
}
