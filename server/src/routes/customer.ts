import { randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { logActivity, logFailure } from "../activity.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireUser } from "../middleware/auth.js";
import { notify } from "../notifications.js";
import { walletTransactionReceipt } from "../receipts.js";
import { transferDetails } from "../transfer-history.js";
import { transferDescription } from "../transfers-core.js";
import { hashRechargeCode, isWellFormedRechargeCode } from "../wallet.js";

const router = Router();
router.use(requireUser);

router.get("/addresses", async (request, response) => {
  const { data, error } = await supabase.from("Address").select("*")
    .eq("userId", request.userId).order("createdAt", { ascending: false });
  if (error) throw new Error(`Could not load addresses: ${error.message}`);
  response.json({ addresses: data ?? [] });
});

router.post("/addresses", async (request, response) => {
  const input = z.object({
    label: z.string().trim().max(80).optional(),
    recipient: z.string().trim().min(2).max(160),
    phone: z.string().trim().regex(/^(?:\+216)?[24579]\d{7}$/),
    street: z.string().trim().min(3).max(240),
    city: z.string().trim().min(2).max(100),
    postalCode: z.string().trim().max(20).optional(),
    region: z.string().trim().min(2).max(100).default("Tunis"),
  }).parse(request.body);
  const now = new Date().toISOString();
  const { data, error } = await supabase.from("Address").insert({
    ...input,
    id: randomUUID(),
    userId: request.userId,
    countryCode: "TN",
    createdAt: now,
    updatedAt: now,
  }).select("*").single();
  if (error) throw new Error(`Could not save address: ${error.message}`);
  response.status(201).json({ address: data });
});

router.delete("/addresses/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { data, error } = await supabase.from("Address").delete()
    .eq("id", id).eq("userId", request.userId).select("id").maybeSingle();
  if (error) throw new Error(`Could not delete address: ${error.message}`);
  if (!data) throw new HttpError(404, "ADDRESS_NOT_FOUND", "This address was not found.");
  response.status(204).end();
});

router.post("/orders", async (request, response) => {
  const input = z.object({
    addressId: z.string().min(1),
    // Optional: without a zone the order has no delivery fee.
    deliveryZoneId: z.string().trim().max(100).optional().transform((value) => value || null),
    items: z.array(z.object({
      productId: z.string().min(1),
      quantity: z.coerce.number().finite().positive().max(100000),
    })).min(1).max(50),
    paymentMethod: z.enum(["cash_on_delivery", "wallet"]).default("cash_on_delivery"),
  }).parse(request.body);
  const productIds = [...new Set(input.items.map((item) => item.productId))];
  const { data: inventoryRows, error: inventoryError } = await supabase.from("Inventory")
    .select("id,productId").in("productId", productIds);
  if (inventoryError) throw new Error(`Could not verify order stock: ${inventoryError.message}`);
  const inventoryByProduct = new Map((inventoryRows ?? []).map((inventory) => [inventory.productId as string, inventory.id as string]));
  if (productIds.some((productId) => !inventoryByProduct.has(productId))) {
    throw new HttpError(409, "STOCK_REQUIRES_VERIFICATION", "Stock must be recorded and verified before an order can be placed.");
  }
  const inventoryIds = productIds.map((productId) => inventoryByProduct.get(productId) as string);
  const { data: stockMovements, error: movementError } = await supabase.from("InventoryMovement")
    .select("inventoryId")
    .in("inventoryId", inventoryIds)
    .in("type", ["received", "adjustment"]);
  if (movementError) throw new Error(`Could not verify order stock: ${movementError.message}`);
  const verifiedInventoryIds = new Set((stockMovements ?? []).map((movement) => movement.inventoryId as string));
  if (inventoryIds.some((inventoryId) => !verifiedInventoryIds.has(inventoryId))) {
    throw new HttpError(409, "STOCK_REQUIRES_VERIFICATION", "Stock must be recorded and verified before an order can be placed.");
  }
  const payWithWallet = input.paymentMethod === "wallet";
  const { data: order, error } = await supabase.rpc(payWithWallet ? "create_customer_order_with_wallet" : "create_customer_order", {
    p_user_id: request.userId,
    p_address_id: input.addressId,
    p_delivery_zone_id: input.deliveryZoneId,
    p_items: input.items,
  });
  if (error) {
    if (error.code === "PGRST202") {
      throw new HttpError(
        503,
        "CHECKOUT_MIGRATION_REQUIRED",
        "Apply the Supabase SQL migrations before enabling checkout.",
      );
    }
    if (error.message.includes("INVALID_ADDRESS")) {
      throw new HttpError(400, "INVALID_ADDRESS", "Choose one of your saved addresses.");
    }
    if (error.message.includes("DELIVERY_UNAVAILABLE") && !input.deliveryZoneId) {
      throw new HttpError(503, "CHECKOUT_MIGRATION_REQUIRED", "Apply migration 20261220220000_optional_zone_delivery_confirmation.sql to order without a delivery zone.");
    }
    if (error.message.includes("DELIVERY_UNAVAILABLE")) {
      throw new HttpError(409, "DELIVERY_UNAVAILABLE", "Delivery is not available in the selected zone.");
    }
    if (error.message.includes("PRODUCT_UNAVAILABLE")) {
      throw new HttpError(409, "PRODUCT_UNAVAILABLE", "One or more products are no longer available.");
    }
    if (error.message.includes("INSUFFICIENT_STOCK")) {
      throw new HttpError(409, "INSUFFICIENT_STOCK", "There is not enough available stock.");
    }
    if (error.message.includes("INSUFFICIENT_BALANCE")) {
      throw new HttpError(409, "INSUFFICIENT_BALANCE", "Your credit is not enough to pay this order.");
    }
    if (error.message.includes("MINIMUM_ORDER_QUANTITY")) {
      throw new HttpError(400, "MINIMUM_ORDER_QUANTITY", "An item is below its minimum order quantity.");
    }
    throw new Error(`Could not create order: ${error.message}`);
  }
  response.status(201).json({ order });
});

const redeemLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => request.userId ?? "anonymous",
});

const walletQuery = z.object({
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(5).max(50).default(20),
});

router.get("/wallet", async (request, response) => {
  const { before, limit } = walletQuery.parse(request.query);
  // Before migration 20261222120000 there is no transferId / accountNumber: fall back to the older columns.
  const loadTransactions = (columns: string) => {
    let query = supabase.from("WalletTransaction").select(columns)
      .eq("userId", request.userId).order("createdAt", { ascending: false }).limit(limit);
    if (before) query = query.lt("createdAt", before);
    return query;
  };
  const loadUser = (columns: string) => supabase.from("User").select(columns).eq("id", request.userId).maybeSingle();
  const baseColumns = "id,type,amountTnd,balanceAfterTnd,reference,createdAt";
  let [userResult, transactionResult] = await Promise.all([
    loadUser("walletBalanceTnd,accountNumber"),
    loadTransactions(`${baseColumns},transferId`),
  ]);
  if (userResult.error && /accountNumber/.test(userResult.error.message)) userResult = await loadUser("walletBalanceTnd");
  if (transactionResult.error && /transferId/.test(transactionResult.error.message)) transactionResult = await loadTransactions(baseColumns);
  if (userResult.error) throw new Error(`Could not load credit: ${userResult.error.message}`);
  if (transactionResult.error) throw new Error(`Could not load credit history: ${transactionResult.error.message}`);
  const user = userResult.data as unknown as { walletBalanceTnd: number; accountNumber?: string } | null;
  const rows = (transactionResult.data ?? []) as unknown as {
    id: string; type: string; amountTnd: number; balanceAfterTnd: number; reference: string | null; createdAt: string; transferId?: string | null;
  }[];
  const transfers = await transferDetails(rows.map((row) => row.transferId), request.userId as string);
  response.set("Cache-Control", "no-store");
  response.json({
    balanceTnd: Number(user?.walletBalanceTnd ?? 0),
    accountNumber: user?.accountNumber ?? null,
    transactions: rows.map(({ transferId, ...transaction }) => {
      const transfer = transferId ? transfers.get(transferId) : undefined;
      return {
        ...transaction,
        amountTnd: Number(transaction.amountTnd),
        balanceAfterTnd: Number(transaction.balanceAfterTnd),
        counterpartName: transfer?.counterpartName ?? null,
        description: transfer ? transferDescription(transaction.type, transfer.counterpartName, transfer.note) : null,
      };
    }),
    nextBefore: rows.length === limit ? rows[rows.length - 1].createdAt : null,
  });
});

router.get("/wallet/transactions/:id/receipt", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const receipt = await walletTransactionReceipt(id, request.userId as string);
  if (!receipt) throw new HttpError(404, "RECEIPT_NOT_FOUND", "This receipt does not exist.");
  response.set("Cache-Control", "no-store");
  response.json({ receipt });
});

router.post("/wallet/redeem", redeemLimiter, async (request, response) => {
  const { code } = z.object({ code: z.string().trim().min(4).max(40) }).parse(request.body);
  if (!isWellFormedRechargeCode(code)) {
    await logFailure(request, "recharge", "CODE_INVALID");
    throw new HttpError(400, "CODE_INVALID", "This recharge code is not valid.");
  }
  const { data, error } = await supabase.rpc("redeem_recharge_code", {
    p_code_hash: hashRechargeCode(code),
    p_user_id: request.userId,
  });
  if (error) {
    const known: [string, number, string][] = [
      ["CODE_INVALID", 400, "This recharge code is not valid."],
      ["CODE_ALREADY_USED", 409, "This recharge code was already used."],
      ["CODE_DISABLED", 409, "This recharge code has been disabled."],
    ];
    const match = known.find(([knownCode]) => error.message.includes(knownCode));
    if (match) {
      await logFailure(request, "recharge", match[0]);
      throw new HttpError(match[1], match[0], match[2]);
    }
    throw new Error(`Could not redeem recharge code: ${error.message}`);
  }
  const result = data as { amountTnd: number; balanceTnd: number; channel: string };
  await Promise.all([
    logActivity(request, {
      action: "recharge_redeemed",
      entityType: "user",
      entityId: request.userId,
      summary: `Recharge par code : +${Number(result.amountTnd).toFixed(3)} TND (${result.channel})`,
      details: { amountTnd: Number(result.amountTnd), channel: result.channel },
    }),
    notify(request.userId, {
      type: "recharge_redeemed",
      title: "Crédit rechargé",
      body: `+${Number(result.amountTnd).toFixed(3)} TND · nouveau solde ${Number(result.balanceTnd).toFixed(3)} TND`,
      link: "/compte",
    }),
  ]);
  response.json({ amountTnd: Number(result.amountTnd), balanceTnd: Number(result.balanceTnd), channel: result.channel });
});

// Payment page shown after the order is confirmed: the customer pays now with
// credit, or chooses how they will pay the delivery person.
const payChoiceLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => `order-pay:${request.userId ?? "anonymous"}`,
});

router.post("/orders/:id/payment-choice", payChoiceLimiter, async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { method } = z.object({ method: z.enum(["wallet", "qr_nfc", "card_terminal", "cash"]) }).parse(request.body);

  // The order must belong to the signed-in customer (never trusted from the browser).
  const { data: order, error } = await supabase.from("Order")
    .select("id,orderNumber,status,totalTnd,paymentToken,payments:Payment(status,createdAt)")
    .eq("id", id).eq("userId", request.userId).maybeSingle();
  if (error) throw new Error(`Could not load order: ${error.message}`);
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
  if (order.status === "cancelled") throw new HttpError(409, "ORDER_CANCELLED", "This order was cancelled.");
  const latest = [...((order as { payments?: { status: string; createdAt: string }[] }).payments ?? [])]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  if (latest?.status === "paid") throw new HttpError(409, "ALREADY_PAID", "This order is already paid.");

  const savePreference = async () => {
    const { error: updateError } = await supabase.from("Order").update({ paymentPreference: method }).eq("id", id);
    // Before migration 20261220220000 the column does not exist: the choice is simply not stored.
    if (updateError && !/paymentPreference/.test(updateError.message) && updateError.code !== "PGRST204") {
      throw new Error(`Could not save payment choice: ${updateError.message}`);
    }
    return !updateError;
  };

  if (method !== "wallet") {
    const saved = await savePreference();
    await logActivity(request, {
      action: "payment_choice",
      entityType: "order",
      entityId: id,
      summary: `Mode de paiement choisi · ${order.orderNumber} · ${method}`,
      details: { method },
    });
    response.json({ method, paid: false, saved });
    return;
  }

  let token = order.paymentToken as string | null;
  if (!token) {
    token = randomBytes(24).toString("base64url");
    const { error: tokenError } = await supabase.from("Order").update({ paymentToken: token }).eq("id", id).is("paymentToken", null);
    if (tokenError) throw new Error(`Could not prepare payment: ${tokenError.message}`);
    const { data: reloaded } = await supabase.from("Order").select("paymentToken").eq("id", id).maybeSingle();
    token = reloaded?.paymentToken ?? token;
  }
  const { data, error: payError } = await supabase.rpc("pay_order_with_wallet", { p_payment_token: token, p_user_id: request.userId });
  if (payError) {
    if (payError.message.includes("INSUFFICIENT_BALANCE")) {
      await logFailure(request, "payment", "INSUFFICIENT_BALANCE", { orderId: id });
      throw new HttpError(409, "INSUFFICIENT_BALANCE", "Your credit is not enough to pay this order.");
    }
    if (payError.message.includes("ALREADY_PAID")) throw new HttpError(409, "ALREADY_PAID", "This order is already paid.");
    if (payError.message.includes("ORDER_CANCELLED")) throw new HttpError(409, "ORDER_CANCELLED", "This order was cancelled.");
    throw new Error(`Could not pay order: ${payError.message}`);
  }
  const result = data as { orderId: string; orderNumber: string; amountTnd: number; balanceTnd: number };
  await savePreference();
  await Promise.all([
    logActivity(request, {
      action: "qr_wallet_payment",
      entityType: "order",
      entityId: id,
      summary: `Commande payée avec le crédit · ${result.orderNumber} · ${Number(result.amountTnd).toFixed(3)} TND`,
      details: { orderNumber: result.orderNumber, amountTnd: Number(result.amountTnd) },
    }),
    notify(request.userId, {
      type: "payment_sent",
      title: "Paiement effectué",
      body: `Commande ${result.orderNumber} payée : ${Number(result.amountTnd).toFixed(3)} TND avec votre crédit.`,
      link: "/compte",
    }),
  ]);
  response.json({ method, paid: true, amountTnd: Number(result.amountTnd), balanceTnd: Number(result.balanceTnd) });
});

router.get("/orders", async (request, response) => {
  const { data, error } = await supabase.from("Order")
    .select("*, items:OrderItem(*, product:Product(images:ProductImage(url,sortOrder))), payments:Payment(status,provider,amountTnd,createdAt)")
    .eq("userId", request.userId).order("createdAt", { ascending: false });
  if (error) throw new Error(`Could not load orders: ${error.message}`);
  response.json({
    orders: (data ?? []).map((order) => ({
      ...order,
      subtotalTnd: Number(order.subtotalTnd),
      deliveryFeeTnd: Number(order.deliveryFeeTnd),
      totalTnd: Number(order.totalTnd),
      items: (order.items ?? []).map(({ product, ...item }: Record<string, unknown> & { product?: { images?: { url: string; sortOrder: number }[] } | null }) => ({
        ...item,
        imageUrl: [...(product?.images ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)[0]?.url ?? null,
        quantity: Number(item.quantity),
        unitPriceTnd: Number(item.unitPriceTnd),
        lineTotalTnd: Number(item.lineTotalTnd),
      })),
      payments: (order.payments ?? []).map((payment: Record<string, unknown>) => ({
        ...payment,
        amountTnd: Number(payment.amountTnd),
      })),
    })),
  });
});

export default router;
