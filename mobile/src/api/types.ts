// Shapes returned by the MARCHA API (server/src/routes/*).

export type WalletTransaction = {
  id: string;
  type: string;
  amountTnd: number;
  balanceAfterTnd: number;
  reference: string | null;
  createdAt: string;
  counterpartName?: string | null;
  description?: string | null;
};

export type WalletResponse = {
  balanceTnd: number;
  accountNumber?: string | null;
  transactions: WalletTransaction[];
  nextBefore: string | null;
};

export type TransferMe = { accountNumber: string | null; dailyLimitTnd: number; sentTodayTnd: number; remainingTodayTnd: number };

export type ReceiptItem = { productName: string; unit: string; quantity: number; lineTotalTnd: number };

export type Receipt = {
  reference: string;
  kind: "pos_sale" | "order" | "wallet";
  title: string;
  status: string;
  method: "wallet" | "cash" | "card" | null;
  amountTnd: number;
  date: string;
  orderNumber: string | null;
  description: string | null;
  employeeFirstName: string | null;
  payerFirstName: string | null;
  balanceAfterTnd: number | null;
  refundedAt: string | null;
  items: ReceiptItem[];
};
