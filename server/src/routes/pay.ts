import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { logActivity, logFailure } from "../activity.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireUser } from "../middleware/auth.js";
import { notify } from "../notifications.js";
import { matchPaymentError, receiptReference } from "../payments-core.js";
import { applyShopSaleStock } from "../shop-products.js";

// Payment page behind the employee's QR code / NFC tag. It shows the order
// number, items and amounts, but no name, address or phone number.
const router = Router();

router.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
}));

// A payer can try at most 10 payments a minute, whatever their IP address.
const payLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => `pay:${request.userId ?? "anonymous"}`,
});

function parseToken(value: unknown): string {
  const parsed = z.string().regex(/^[A-Za-z0-9_-]{24,64}$/).safeParse(value);
  if (!parsed.success) throw new HttpError(404, "RECEIPT_NOT_FOUND", "This payment link is not valid.");
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Employee's fixed QR code / NFC link: shows the amount the employee entered
// ---------------------------------------------------------------------------

async function loadPayPoint(token: string) {
  const { data: payPoint, error } = await supabase.from("EmployeePayPoint")
    .select("employeeUserId").eq("token", token).maybeSingle();
  if (error) throw new Error(`Could not load payment point: ${error.message}`);
  if (!payPoint) throw new HttpError(404, "PAY_POINT_NOT_FOUND", "This payment QR code is not valid.");
  return payPoint.employeeUserId as string;
}

/** Marks a pending request whose time ran out as expired, once, and tells the employee. */
async function expireRequest(requestId: string, employeeId: string, amountTnd: number) {
  const { data, error } = await supabase.from("PaymentRequest")
    .update({ status: "expired" }).eq("id", requestId).eq("status", "pending").select("id");
  // Before migration 20261220200000 the 'expired' status does not exist: the request simply stays pending.
  if (error || !data?.length) return;
  await notify(employeeId, {
    type: "payment_expired",
    title: "Paiement expiré",
    body: `Le client n'a pas payé les ${amountTnd.toFixed(3)} TND à temps.`,
    link: "/employe",
  });
}

const requestColumns = "id,amountTnd,description,orderId,status,expiresAt,paidAt,createdAt";
const isCashCardMissing = (error: { message?: string } | null) => Boolean(error?.message && /collectedMethod|customerChoice|collectedByUserId/.test(error.message));

/** Latest request of a pay point; works before migration 20261220250000 too (no cash/card fields). */
async function latestRequest(employeeId: string) {
  const query = (columns: string) => supabase.from("PaymentRequest").select(columns)
    .eq("employeeUserId", employeeId).order("createdAt", { ascending: false }).limit(1);
  let result = await query(`${requestColumns},customerChoice,items`);
  if (result.error && /items/.test(result.error.message)) result = await query(`${requestColumns},customerChoice`);
  if (isCashCardMissing(result.error)) result = await query(requestColumns);
  return result as unknown as { data: Record<string, any>[] | null; error: { message: string } | null };
}

router.get("/employee/:token", async (request, response) => {
  const token = parseToken(request.params.token);
  const employeeId = await loadPayPoint(token);
  const watch = z.string().min(1).max(100).optional().catch(undefined).parse(request.query.watch || undefined);
  const [{ data: employee, error: employeeError }, { data: requests, error: requestError }] = await Promise.all([
    supabase.from("User").select("firstName,isActive").eq("id", employeeId).maybeSingle(),
    latestRequest(employeeId),
  ]);
  if (employeeError) throw new Error(`Could not load employee: ${employeeError.message}`);
  if (requestError) throw new Error(`Could not load payment: ${requestError.message}`);
  if (!employee?.isActive) throw new HttpError(404, "PAY_POINT_NOT_FOUND", "This payment QR code is not valid.");

  // Only an open, unexpired amount is shown; paid or old ones are not.
  const latest = requests?.[0];
  const isExpired = latest?.status === "pending" && new Date(latest.expiresAt).getTime() <= Date.now();
  const open = latest && latest.status === "pending" && !isExpired ? latest : null;
  if (latest && isExpired) await expireRequest(latest.id, employeeId, Number(latest.amountTnd));

  let items: { id: string; productName: string; unit: string; quantity: number; lineTotalTnd: number }[] = [];
  if (open?.orderId) {
    const { data: orderItems, error: itemError } = await supabase.from("OrderItem")
      .select("id,productName,unit,quantity,lineTotalTnd,createdAt").eq("orderId", open.orderId).order("createdAt");
    if (itemError) throw new Error(`Could not load order items: ${itemError.message}`);
    items = (orderItems ?? []).map((item) => ({
      id: item.id, productName: item.productName, unit: item.unit,
      quantity: Number(item.quantity), lineTotalTnd: Number(item.lineTotalTnd),
    }));
  } else if (open && Array.isArray(open.items)) {
    // Shop sale: the scanned products, as priced by the server.
    items = (open.items as { productId: string; name: string; unit: string; quantity: number; lineTotalTnd: number }[]).map((line, index) => ({
      id: `${line.productId}-${index}`, productName: line.name, unit: line.unit,
      quantity: Number(line.quantity), lineTotalTnd: Number(line.lineTotalTnd),
    }));
  }

  // The customer who chose cash or card waits on this page: tell them when the employee confirms.
  let watched: { id: string; status: string; method: string | null; amountTnd: number } | null = null;
  if (watch) {
    const { data: row, error: watchError } = await supabase.from("PaymentRequest")
      .select("id,status,amountTnd,collectedMethod").eq("id", watch).eq("employeeUserId", employeeId).maybeSingle();
    if (!watchError && row) {
      watched = { id: row.id, status: row.status, method: row.status === "paid" ? row.collectedMethod ?? "wallet" : null, amountTnd: Number(row.amountTnd) };
    }
  }

  response.set("Cache-Control", "no-store");
  response.json({
    employeeFirstName: employee.firstName,
    request: open
      ? {
        id: open.id,
        amountTnd: Number(open.amountTnd),
        description: open.description,
        expiresAt: open.expiresAt,
        customerChoice: open.customerChoice ?? null,
        items,
      }
      : null,
    watched,
  });
});

// The customer says how they will pay the employee (cash or card on the terminal).
// It only informs the employee: nothing is paid until the employee confirms.
// No account needed: a customer without MARCHA credit can still pay in cash.
router.post("/employee/:token/requests/:id/choice", async (request, response) => {
  const token = parseToken(request.params.token);
  const requestId = z.string().min(1).max(100).parse(request.params.id);
  const { method } = z.object({ method: z.enum(["cash", "card"]) }).parse(request.body);
  const employeeId = await loadPayPoint(token);
  const { data, error } = await supabase.from("PaymentRequest").update({ customerChoice: method })
    .eq("id", requestId).eq("employeeUserId", employeeId).eq("status", "pending").gt("expiresAt", new Date().toISOString())
    .select("id,amountTnd").maybeSingle();
  if (isCashCardMissing(error)) {
    throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply migration 20261220250000_pay_point_cash_card.sql to pay in cash or by card.");
  }
  if (error) throw new Error(`Could not save the payment choice: ${error.message}`);
  if (!data) throw new HttpError(409, "REQUEST_NOT_PENDING", "This amount is no longer waiting for payment.");
  await notify(employeeId, {
    type: "payment_choice",
    title: method === "cash" ? "Le client paie en espèces" : "Le client paie par carte",
    body: `${Number(data.amountTnd).toFixed(3)} TND · confirmez quand c'est encaissé.`,
    link: "/employe",
  });
  response.json({ ok: true, method });
});

router.post("/employee/:token/requests/:id/wallet", requireUser, payLimiter, async (request, response) => {
  const token = parseToken(request.params.token);
  const requestId = z.string().min(1).max(100).parse(request.params.id);
  const { data, error } = await supabase.rpc("pay_payment_request", {
    p_request_id: requestId,
    p_pay_token: token,
    p_user_id: request.userId,
  });
  if (error) {
    if (error.code === "PGRST202") {
      throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply the latest Supabase migration to enable QR payments.");
    }
    const match = matchPaymentError(error.message);
    if (match) {
      await logFailure(request, "payment", match.code, { requestId });
      throw new HttpError(match.status, match.code, match.message);
    }
    throw new Error(`Could not pay: ${error.message}`);
  }
  const result = data as {
    requestId: string; employeeUserId: string; orderId: string | null;
    amountTnd: number; balanceTnd: number; replayed?: boolean;
  };
  const amount = Number(result.amountTnd);
  const reference = receiptReference(result.requestId);
  await applyShopSaleStock(result.requestId);
  // Paying twice (double tap, retry after a network error) returns the first payment, without logging it again.
  if (result.replayed) {
    response.json({ amountTnd: amount, balanceTnd: Number(result.balanceTnd), requestId: result.requestId, reference, replayed: true });
    return;
  }
  await Promise.all([
    notify(result.employeeUserId, {
      type: "payment_received",
      title: "Paiement reçu",
      body: `${amount.toFixed(3)} TND payés par crédit MARCHA · ${reference}`,
      link: "/employe",
    }),
    notify(request.userId, {
      type: "payment_sent",
      title: "Paiement effectué",
      body: `${amount.toFixed(3)} TND payés avec votre crédit · ${reference}`,
      link: "/compte",
    }),
  ]);
  await logActivity(request, {
    action: "pay_point_payment",
    entityType: result.orderId ? "order" : "payment_request",
    entityId: result.orderId ?? result.requestId,
    summary: `Payé par QR / NFC avec le crédit : ${Number(result.amountTnd).toFixed(3)} TND`,
    details: { amountTnd: Number(result.amountTnd), employeeUserId: result.employeeUserId, requestId: result.requestId },
  });
  response.json({ amountTnd: amount, balanceTnd: Number(result.balanceTnd), requestId: result.requestId, reference });
});

router.get("/:token", async (request, response) => {
  const token = parseToken(request.params.token);

  const { data: order, error } = await supabase.from("Order")
    .select("orderNumber,status,createdAt,subtotalTnd,deliveryFeeTnd,totalTnd," +
      "items:OrderItem(id,productName,unit,quantity,lineTotalTnd,createdAt)," +
      "payments:Payment(status,collectedMethod,collectedAt,createdAt)")
    .eq("paymentToken", token).maybeSingle();
  if (error) throw new Error(`Could not load receipt: ${error.message}`);
  if (!order) throw new HttpError(404, "RECEIPT_NOT_FOUND", "This payment link is not valid.");

  const row = order as unknown as Record<string, any>;
  const payment = [...(row.payments ?? [])]
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))[0];
  const items = [...(row.items ?? [])]
    .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
    .map((item) => ({
      id: item.id,
      productName: item.productName,
      unit: item.unit,
      quantity: Number(item.quantity),
      lineTotalTnd: Number(item.lineTotalTnd),
    }));

  response.set("Cache-Control", "no-store");
  response.json({
    receipt: {
      orderNumber: row.orderNumber,
      orderStatus: row.status,
      createdAt: row.createdAt,
      subtotalTnd: Number(row.subtotalTnd),
      deliveryFeeTnd: Number(row.deliveryFeeTnd),
      totalTnd: Number(row.totalTnd),
      itemCount: items.length,
      items,
      paymentStatus: payment?.status ?? "pending",
      collectedMethod: payment?.collectedMethod ?? null,
      collectedAt: payment?.collectedAt ?? null,
    },
  });
});

router.post("/:token/wallet", requireUser, payLimiter, async (request, response) => {
  const token = parseToken(request.params.token);
  const { data, error } = await supabase.rpc("pay_order_with_wallet", {
    p_payment_token: token,
    p_user_id: request.userId,
  });
  if (error) {
    if (error.code === "PGRST202") {
      throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply the latest Supabase migration to enable QR payments.");
    }
    if (error.message.includes("ORDER_NOT_FOUND")) throw new HttpError(404, "RECEIPT_NOT_FOUND", "This payment link is not valid.");
    if (error.message.includes("ORDER_CANCELLED")) throw new HttpError(409, "ORDER_CANCELLED", "This order was cancelled.");
    if (error.message.includes("ALREADY_PAID")) throw new HttpError(409, "ALREADY_PAID", "This order is already paid.");
    if (error.message.includes("INSUFFICIENT_BALANCE")) {
      await logFailure(request, "payment", "INSUFFICIENT_BALANCE", { paymentToken: "order" });
      throw new HttpError(409, "INSUFFICIENT_BALANCE", "Your credit is not enough to pay this order.");
    }
    throw new Error(`Could not pay order: ${error.message}`);
  }
  const result = data as { orderId: string; orderNumber: string; amountTnd: number; balanceTnd: number };
  await logActivity(request, {
    action: "qr_wallet_payment",
    entityType: "order",
    entityId: result.orderId,
    summary: `Payée par QR code avec le crédit · ${result.orderNumber} · ${Number(result.amountTnd).toFixed(3)} TND`,
    details: { orderNumber: result.orderNumber, amountTnd: Number(result.amountTnd) },
  });
  response.json({
    orderNumber: result.orderNumber,
    amountTnd: Number(result.amountTnd),
    balanceTnd: Number(result.balanceTnd),
  });
});

export default router;
