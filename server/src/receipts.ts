import { supabase } from "./database.js";
import { receiptReference } from "./payments-core.js";
import { transferDetails } from "./transfer-history.js";
import { transferDescription } from "./transfers-core.js";

// Receipts show amounts, items, the employee's and payer's first names, and the method.
// Never an address, phone number, email or full name.

export type ReceiptItem = { productName: string; unit: string; quantity: number; lineTotalTnd: number };

export type Receipt = {
  reference: string;
  kind: "pos_sale" | "order" | "wallet";
  title: string;
  status: "paid" | "pending" | "cancelled" | "expired" | "refunded" | "completed";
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

type Owned<T> = { receipt: T; employeeUserId: string | null; payerUserId: string | null };

async function firstNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return new Map();
  const { data, error } = await supabase.from("User").select("id,firstName").in("id", unique);
  if (error) throw new Error(`Could not load names: ${error.message}`);
  return new Map((data ?? []).map((user) => [user.id as string, user.firstName as string]));
}

async function orderDetails(orderId: string | null | undefined) {
  if (!orderId) return { orderNumber: null as string | null, items: [] as ReceiptItem[] };
  const { data, error } = await supabase.from("Order")
    .select("orderNumber,items:OrderItem(productName,unit,quantity,lineTotalTnd,createdAt)")
    .eq("id", orderId).maybeSingle();
  if (error) throw new Error(`Could not load order: ${error.message}`);
  const row = data as Record<string, any> | null;
  return {
    orderNumber: (row?.orderNumber ?? null) as string | null,
    items: [...(row?.items ?? [])]
      .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
      .map((item) => ({
        productName: item.productName, unit: item.unit,
        quantity: Number(item.quantity), lineTotalTnd: Number(item.lineTotalTnd),
      })),
  };
}

/** Receipt of a QR / NFC payment request. */
export async function paymentRequestReceipt(id: string): Promise<Owned<Receipt> | null> {
  const { data: row, error } = await supabase.from("PaymentRequest").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load payment: ${error.message}`);
  if (!row) return null;
  const [names, order] = await Promise.all([firstNames([row.employeeUserId, row.paidByUserId]), orderDetails(row.orderId)]);
  const refundedAt = (row.refundedAt ?? null) as string | null;
  return {
    employeeUserId: row.employeeUserId,
    payerUserId: row.paidByUserId ?? null,
    receipt: {
      reference: receiptReference(row.id),
      kind: row.orderId ? "order" : "pos_sale",
      title: row.orderId ? `Commande ${order.orderNumber ?? ""}`.trim() : (row.description || "Achat MARCHA"),
      status: refundedAt ? "refunded" : row.status,
      method: row.status === "paid" ? row.collectedMethod ?? "wallet" : null,
      amountTnd: Number(row.amountTnd),
      date: row.paidAt ?? row.createdAt,
      orderNumber: order.orderNumber,
      description: row.description ?? null,
      employeeFirstName: names.get(row.employeeUserId) ?? null,
      payerFirstName: row.paidByUserId ? names.get(row.paidByUserId) ?? null : null,
      balanceAfterTnd: null,
      refundedAt,
      items: order.items,
    },
  };
}

/** Receipt of an order payment collected in cash, by card terminal or with credit. */
export async function orderPaymentReceipt(paymentId: string): Promise<Owned<Receipt> | null> {
  const { data: row, error } = await supabase.from("Payment")
    .select("id,orderId,status,amountTnd,collectedMethod,collectedAt,collectedByUserId,createdAt,order:Order(userId)")
    .eq("id", paymentId).maybeSingle();
  if (error) throw new Error(`Could not load payment: ${error.message}`);
  if (!row) return null;
  const payment = row as Record<string, any>;
  const customerId = (payment.order?.userId ?? null) as string | null;
  const [names, order] = await Promise.all([firstNames([payment.collectedByUserId, customerId]), orderDetails(payment.orderId)]);
  return {
    employeeUserId: payment.collectedByUserId ?? null,
    payerUserId: customerId,
    receipt: {
      reference: receiptReference(payment.id),
      kind: "order",
      title: `Commande ${order.orderNumber ?? ""}`.trim(),
      status: payment.status === "paid" ? "paid" : payment.status === "refunded" ? "refunded" : "pending",
      method: payment.collectedMethod ?? null,
      amountTnd: Number(payment.amountTnd),
      date: payment.collectedAt ?? payment.createdAt,
      orderNumber: order.orderNumber,
      description: null,
      employeeFirstName: payment.collectedByUserId ? names.get(payment.collectedByUserId) ?? null : null,
      payerFirstName: customerId ? names.get(customerId) ?? null : null,
      balanceAfterTnd: null,
      refundedAt: null,
      items: order.items,
    },
  };
}

const walletTitles: Record<string, string> = {
  signup_bonus: "Bonus de bienvenue",
  recharge_code: "Recharge par code",
  order_payment: "Paiement de commande",
  order_refund: "Remboursement de commande",
  pos_payment: "Paiement QR / NFC",
  pos_refund: "Remboursement QR / NFC",
  transfer_in: "Crédit reçu",
  transfer_out: "Crédit envoyé",
};

/** Receipt of one wallet movement, for the customer who owns it. */
export async function walletTransactionReceipt(id: string, userId: string): Promise<Receipt | null> {
  const { data: row, error } = await supabase.from("WalletTransaction").select("*")
    .eq("id", id).eq("userId", userId).maybeSingle();
  if (error) throw new Error(`Could not load transaction: ${error.message}`);
  if (!row) return null;

  const base: Receipt = {
    reference: receiptReference(row.id),
    kind: "wallet",
    title: walletTitles[row.type] ?? row.type,
    status: "completed",
    method: "wallet",
    amountTnd: Number(row.amountTnd),
    date: row.createdAt,
    orderNumber: null,
    description: row.type === "recharge_code" ? null : row.reference ?? null,
    employeeFirstName: null,
    payerFirstName: null,
    balanceAfterTnd: Number(row.balanceAfterTnd),
    refundedAt: null,
    items: [],
  };

  if (row.transferId) {
    const transfer = (await transferDetails([row.transferId], userId)).get(row.transferId);
    return { ...base, description: transferDescription(row.type, transfer?.counterpartName ?? null, transfer?.note ?? null) };
  }

  // Payments made with the employee's QR code also show who served the customer.
  if (row.paymentRequestId) {
    const linked = await paymentRequestReceipt(row.paymentRequestId);
    if (linked) {
      return {
        ...base,
        reference: linked.receipt.reference,
        orderNumber: linked.receipt.orderNumber,
        employeeFirstName: linked.receipt.employeeFirstName,
        refundedAt: linked.receipt.refundedAt,
        items: linked.receipt.items,
      };
    }
  }
  if (row.orderId) {
    const order = await orderDetails(row.orderId);
    return { ...base, orderNumber: order.orderNumber, items: order.items };
  }
  return base;
}
