import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { logActivity } from "../activity.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireEmployee, requireUser } from "../middleware/auth.js";
import { notify, notifyAdmins } from "../notifications.js";
import { addDays, startOfTunisDay, tunisDate } from "../payments-core.js";
import { orderPaymentReceipt, paymentRequestReceipt } from "../receipts.js";
import { applyShopSaleStock, findShopProduct, priceShopCart, searchShopProducts } from "../shop-products.js";

const router = Router();
router.use(requireUser, requireEmployee);

const orderStatuses = ["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled"] as const;

function throwDatabaseError(error: { message: string } | null, message: string): void {
  if (error) throw new Error(`${message}: ${error.message}`);
}

function mapOrder(order: Record<string, any>) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt,
    subtotalTnd: Number(order.subtotalTnd),
    deliveryFeeTnd: Number(order.deliveryFeeTnd),
    totalTnd: Number(order.totalTnd),
    address: order.address
      ? {
        recipient: order.address.recipient,
        phone: order.address.phone,
        street: order.address.street,
        city: order.address.city,
      }
      : null,
    items: [...(order.items ?? [])]
      .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
      .map((item) => ({
        id: item.id,
        productName: item.productName,
        unit: item.unit,
        quantity: Number(item.quantity),
        lineTotalTnd: Number(item.lineTotalTnd),
      })),
    payment: latestPayment(order.payments),
    delivery: {
      deliveredAt: (order.deliveredAt ?? null) as string | null,
      failedAt: (order.deliveryFailedAt ?? null) as string | null,
      failureReason: (order.deliveryFailureReason ?? null) as string | null,
      attempts: Number(order.deliveryAttempts ?? 0),
    },
    paymentPreference: (order.paymentPreference ?? null) as "wallet" | "qr_nfc" | "card_terminal" | "cash" | null,
  };
}

function latestPayment(payments: Record<string, any>[] | null | undefined) {
  const latest = [...(payments ?? [])].sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))[0];
  if (!latest) return null;
  return {
    id: latest.id,
    status: latest.status,
    amountTnd: Number(latest.amountTnd),
    collectedMethod: latest.collectedMethod ?? null,
    collectedAt: latest.collectedAt ?? null,
  };
}

const orderSelect = "id,orderNumber,status,createdAt,subtotalTnd,deliveryFeeTnd,totalTnd," +
  "address:Address(recipient,phone,street,city)," +
  "items:OrderItem(id,productName,unit,quantity,lineTotalTnd,createdAt)," +
  "payments:Payment(id,status,amountTnd,collectedMethod,collectedAt,createdAt)";

function isMissingColumn(error: { code?: string; message: string } | null): boolean {
  return Boolean(error && (error.code === "42703" || error.code === "PGRST204"
    || /assignedEmployeeId|deliveredAt|deliveryFailedAt|deliveryFailureReason|deliveryAttempts|paymentPreference/.test(error.message)));
}

// Columns added by migration 20261220220000. Until it is applied, orders load without them.
const deliveryFields = ",deliveredAt,deliveryFailedAt,deliveryFailureReason,deliveryAttempts,paymentPreference";

async function loadOrder(id: string) {
  let { data, error } = await supabase.from("Order").select(orderSelect + deliveryFields).eq("id", id).maybeSingle();
  if (isMissingColumn(error)) ({ data, error } = await supabase.from("Order").select(orderSelect).eq("id", id).maybeSingle());
  throwDatabaseError(error, "Could not load order");
  return data as unknown as Record<string, any> | null;
}

router.get("/orders", async (request, response) => {
  const status = z.enum(orderStatuses).optional().parse(request.query.status || undefined);
  const search = z.string().trim().max(60).optional().parse(request.query.search || undefined);
  const isAdmin = (request.roleNames ?? []).includes("admin");
  const build = (withAssignment: boolean, withDelivery = withAssignment) => {
    let query = supabase.from("Order").select(orderSelect + (withAssignment ? ",assignedEmployeeId" : "") + (withDelivery ? deliveryFields : ""))
      .order("createdAt", { ascending: false }).limit(60);
    if (status) query = query.eq("status", status);
    else query = query.neq("status", "cancelled");
    if (search) query = query.ilike("orderNumber", `%${search.replace(/[%_,()]/g, "")}%`);
    // An employee sees the orders assigned to them and the ones nobody has taken yet.
    if (withAssignment && !isAdmin) query = query.or(`assignedEmployeeId.is.null,assignedEmployeeId.eq.${request.userId}`);
    return query;
  };
  let { data, error } = await build(true);
  // Before migration 20261220200000 the assignment column does not exist: show every order.
  if (isMissingColumn(error)) ({ data, error } = await build(true, false));
  if (isMissingColumn(error)) ({ data, error } = await build(false, false));
  throwDatabaseError(error, "Could not load orders");
  response.json({
    orders: (data ?? []).map((order) => {
      const row = order as unknown as Record<string, any>;
      return { ...mapOrder(row), assignedToMe: row.assignedEmployeeId === request.userId };
    }),
  });
});

// ---------------------------------------------------------------------------
// Today's figures, history and receipts for the signed-in employee
// ---------------------------------------------------------------------------

async function dayStats(employeeId: string, day: string) {
  const from = startOfTunisDay(day).toISOString();
  const to = startOfTunisDay(addDays(day, 1)).toISOString();
  const [{ data: requests, error: requestError }, { data: payments, error: paymentError }] = await Promise.all([
    supabase.from("PaymentRequest").select("*")
      .eq("employeeUserId", employeeId).gte("createdAt", from).lt("createdAt", to),
    supabase.from("Payment").select("amountTnd,collectedMethod")
      .eq("collectedByUserId", employeeId).eq("status", "paid").gte("collectedAt", from).lt("collectedAt", to),
  ]);
  throwDatabaseError(requestError, "Could not load today's payments");
  throwDatabaseError(paymentError, "Could not load today's collections");
  const sum = (rows: { amountTnd: unknown }[]) => Number(rows.reduce((total, row) => total + Number(row.amountTnd), 0).toFixed(3));
  const paidRequests = (requests ?? []).filter((row) => row.status === "paid") as { amountTnd: unknown; orderId: string | null; collectedMethod?: string | null }[];
  // Sales with an order also appear as a Payment row: count them once, from the Payment rows.
  const posSales = paidRequests.filter((row) => !row.orderId);
  const posWallet = posSales.filter((row) => !row.collectedMethod || row.collectedMethod === "wallet");
  const posCash = posSales.filter((row) => row.collectedMethod === "cash");
  const posCard = posSales.filter((row) => row.collectedMethod === "card");
  const collected = payments ?? [];
  const cash = collected.filter((row) => row.collectedMethod === "cash");
  const card = collected.filter((row) => row.collectedMethod === "card");
  const wallet = collected.filter((row) => row.collectedMethod === "wallet");
  return {
    day,
    walletTnd: Number((sum(posWallet) + sum(wallet)).toFixed(3)),
    walletCount: posWallet.length + wallet.length,
    cashTnd: Number((sum(cash) + sum(posCash)).toFixed(3)),
    cashCount: cash.length + posCash.length,
    cardTnd: Number((sum(card) + sum(posCard)).toFixed(3)),
    cardCount: card.length + posCard.length,
    cancelledCount: (requests ?? []).filter((row) => row.status === "cancelled" || row.status === "expired").length,
  };
}

router.get("/summary", async (request, response) => {
  const employeeId = request.userId as string;
  const today = tunisDate();
  const stats = await dayStats(employeeId, today);

  // Once a day, the first time the employee opens the POS, they get yesterday's summary.
  const yesterday = addDays(today, -1);
  const previous = await dayStats(employeeId, yesterday);
  if (previous.walletCount + previous.cashCount + previous.cardCount > 0) {
    const total = previous.walletTnd + previous.cashTnd + previous.cardTnd;
    await notify(employeeId, {
      type: "daily_summary",
      title: `Résumé du ${yesterday.split("-").reverse().join("/")}`,
      body: `${total.toFixed(3)} TND : crédit ${previous.walletTnd.toFixed(3)} · espèces ${previous.cashTnd.toFixed(3)} · carte ${previous.cardTnd.toFixed(3)}`,
      link: "/employe",
      dedupeKey: `daily-summary:${yesterday}`,
    });
  }
  response.set("Cache-Control", "no-store");
  response.json({ summary: stats });
});

const historyQuery = z.object({
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(5).max(50).default(20),
});

type HistoryEntry = {
  id: string;
  kind: "request" | "payment";
  title: string;
  amountTnd: number;
  method: "wallet" | "cash" | "card" | null;
  status: string;
  at: string;
};

router.get("/history", async (request, response) => {
  const { before, limit } = historyQuery.parse(request.query);
  let requestQuery = supabase.from("PaymentRequest").select("*")
    .eq("employeeUserId", request.userId).neq("status", "pending")
    .order("createdAt", { ascending: false }).limit(limit);
  let paymentQuery = supabase.from("Payment")
    .select("id,amountTnd,collectedMethod,collectedAt,status,order:Order(orderNumber)")
    .eq("collectedByUserId", request.userId).in("collectedMethod", ["cash", "card"])
    .order("collectedAt", { ascending: false }).limit(limit);
  if (before) {
    requestQuery = requestQuery.lt("createdAt", before);
    paymentQuery = paymentQuery.lt("collectedAt", before);
  }
  const [{ data: requests, error: requestError }, { data: payments, error: paymentError }] = await Promise.all([requestQuery, paymentQuery]);
  throwDatabaseError(requestError, "Could not load history");
  throwDatabaseError(paymentError, "Could not load history");

  const entries: HistoryEntry[] = [
    // A cash/card sale of an order is listed once, as the order's payment.
    ...(requests ?? []).filter((row) => !(row.orderId && ["cash", "card"].includes(row.collectedMethod))).map((row): HistoryEntry => ({
      id: row.id,
      kind: "request",
      title: row.description || "Vente QR / NFC",
      amountTnd: Number(row.amountTnd),
      method: row.status === "paid" ? row.collectedMethod ?? "wallet" : null,
      status: row.refundedAt ? "refunded" : row.status === "pending" ? "expired" : row.status,
      at: row.createdAt,
    })),
    ...(payments ?? []).map((row): HistoryEntry => {
      const payment = row as unknown as Record<string, any>;
      return {
        id: payment.id,
        kind: "payment",
        title: `Commande ${payment.order?.orderNumber ?? ""}`.trim(),
        amountTnd: Number(payment.amountTnd),
        method: payment.collectedMethod,
        status: payment.status,
        at: payment.collectedAt,
      };
    }),
  ].sort((left, right) => right.at.localeCompare(left.at)).slice(0, limit);

  response.set("Cache-Control", "no-store");
  response.json({ entries, nextBefore: entries.length === limit ? entries[entries.length - 1].at : null });
});

router.get("/receipts/:kind/:id", async (request, response) => {
  const kind = z.enum(["request", "payment"]).parse(request.params.kind);
  const id = z.string().min(1).max(100).parse(request.params.id);
  const found = kind === "request" ? await paymentRequestReceipt(id) : await orderPaymentReceipt(id);
  const isAdmin = (request.roleNames ?? []).includes("admin");
  if (!found || (!isAdmin && found.employeeUserId !== request.userId)) {
    throw new HttpError(404, "RECEIPT_NOT_FOUND", "This receipt does not exist.");
  }
  response.set("Cache-Control", "no-store");
  response.json({ receipt: found.receipt });
});

// Polled by the employee's payment sheet to see when the customer has paid by QR code.
router.get("/orders/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const order = await loadOrder(id);
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
  response.set("Cache-Control", "no-store");
  response.json({ order: mapOrder(order as Record<string, any>) });
});

router.post("/orders/:id/payment-link", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { data: order, error } = await supabase.from("Order").select("id,status,paymentToken").eq("id", id).maybeSingle();
  throwDatabaseError(error, "Could not load order");
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
  if (order.status === "cancelled") throw new HttpError(409, "ORDER_CANCELLED", "This order was cancelled.");

  let token = order.paymentToken as string | null;
  if (!token) {
    token = randomBytes(24).toString("base64url");
    // Only set the token if no other request set one meanwhile.
    const { data: updated, error: updateError } = await supabase.from("Order")
      .update({ paymentToken: token }).eq("id", id).is("paymentToken", null)
      .select("paymentToken").maybeSingle();
    throwDatabaseError(updateError, "Could not create payment link");
    await logActivity(request, {
      action: "payment_link_created",
      entityType: "order",
      entityId: id,
      summary: "QR code / lien de paiement créé",
    });
    if (!updated) {
      const { data: current, error: reloadError } = await supabase.from("Order").select("paymentToken").eq("id", id).maybeSingle();
      throwDatabaseError(reloadError, "Could not load payment link");
      token = current?.paymentToken ?? null;
    }
  }
  if (!token) throw new Error("Could not create payment link: no token was stored.");
  response.json({ token, path: `/payer/${token}` });
});

router.post("/orders/:id/collect", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { method } = z.object({ method: z.enum(["cash", "card"]) }).parse(request.body);

  const { data: order, error } = await supabase.from("Order").select(orderSelect).eq("id", id).maybeSingle();
  throwDatabaseError(error, "Could not load order");
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
  const mapped = mapOrder(order as Record<string, any>);
  if (mapped.status === "cancelled") throw new HttpError(409, "ORDER_CANCELLED", "This order was cancelled.");
  if (!mapped.payment) throw new HttpError(409, "PAYMENT_NOT_FOUND", "This order has no payment to collect.");
  if (mapped.payment.status === "paid") throw new HttpError(409, "ALREADY_PAID", "This order is already paid.");

  const now = new Date().toISOString();
  // The status filter makes this safe if two employees press the button at once.
  const { data: payment, error: updateError } = await supabase.from("Payment").update({
    status: "paid",
    collectedMethod: method,
    collectedAt: now,
    collectedByUserId: request.userId,
    updatedAt: now,
  }).eq("id", mapped.payment.id).eq("status", "pending").select("id").maybeSingle();
  throwDatabaseError(updateError, "Could not record payment");
  if (!payment) throw new HttpError(409, "ALREADY_PAID", "This payment was already recorded.");
  await logActivity(request, {
    action: "payment_collected",
    entityType: "order",
    entityId: id,
    summary: `Paiement encaissé (${method === "card" ? "carte" : "espèces"}) · ${mapped.orderNumber} · ${mapped.totalTnd.toFixed(3)} TND`,
    details: { orderNumber: mapped.orderNumber, method, amountTnd: mapped.totalTnd },
  });

  const reloaded = await loadOrder(id);
  response.json({ order: mapOrder(reloaded as Record<string, any>) });
});

const deliveryReasons = ["client_absent", "client_refused", "wrong_address", "unreachable", "other"] as const;
const deliveryReasonLabels: Record<(typeof deliveryReasons)[number], string> = {
  client_absent: "Client absent",
  client_refused: "Client a refusé la commande",
  wrong_address: "Adresse introuvable",
  unreachable: "Client injoignable",
  other: "Autre",
};

// The delivery employee confirms "delivered" or "not delivered" (with a reason).
router.post("/orders/:id/delivery", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const input = z.object({
    delivered: z.boolean(),
    reason: z.enum(deliveryReasons).optional(),
    note: z.string().trim().max(160).optional(),
  }).refine((value) => value.delivered || value.reason, { message: "Choose why the order was not delivered." })
    .parse(request.body);
  const reasonText = input.reason
    ? [deliveryReasonLabels[input.reason], input.note].filter(Boolean).join(" · ")
    : null;
  const { data, error } = await supabase.rpc("employee_confirm_delivery", {
    p_order_id: id,
    p_employee_id: request.userId,
    p_delivered: input.delivered,
    p_reason: reasonText,
    p_is_admin: (request.roleNames ?? []).includes("admin"),
  });
  if (error) {
    if (error.code === "PGRST202") {
      throw new HttpError(503, "DELIVERY_MIGRATION_REQUIRED", "Apply migration 20261220220000_optional_zone_delivery_confirmation.sql to confirm deliveries.");
    }
    const known: [string, number, string][] = [
      ["ORDER_NOT_FOUND", 404, "This order does not exist."],
      ["ORDER_CANCELLED", 409, "This order was cancelled."],
      ["ALREADY_DELIVERED", 409, "This order is already delivered."],
      ["ORDER_ASSIGNED_TO_OTHER", 403, "This order is assigned to another employee."],
      ["REASON_REQUIRED", 400, "Choose why the order was not delivered."],
      ["ORDER_RESERVATION_MISSING", 409, "Reserved stock is missing for one or more order items."],
    ];
    const match = known.find(([code]) => error.message.includes(code));
    if (match) throw new HttpError(match[1], match[0], match[2]);
    throw new Error(`Could not confirm delivery: ${error.message}`);
  }
  const result = data as { id: string; orderNumber: string; userId: string; delivered: boolean; reason: string | null; attempts: number };
  if (result.delivered) {
    await notify(result.userId, {
      type: "order_delivered",
      title: "Commande livrée",
      body: `Votre commande ${result.orderNumber} a été livrée. Merci !`,
      link: "/compte",
    });
  } else {
    await Promise.all([
      notify(result.userId, {
        type: "delivery_failed",
        title: "Livraison non effectuée",
        body: `Nous n'avons pas pu livrer la commande ${result.orderNumber} (${result.reason}). Nous vous recontactons.`,
        link: "/compte",
      }),
      notifyAdmins({
        type: "delivery_failed",
        title: "Commande non livrée",
        body: `${result.orderNumber} : ${result.reason} (tentative ${result.attempts})`,
        link: "/admin",
      }),
    ]);
  }
  await logActivity(request, {
    action: result.delivered ? "order_delivered" : "delivery_failed",
    entityType: "order",
    entityId: id,
    summary: result.delivered
      ? `Commande livrée · ${result.orderNumber}`
      : `Commande non livrée · ${result.orderNumber} · ${result.reason}`,
    details: { reason: result.reason, attempts: result.attempts },
  });
  const reloaded = await loadOrder(id);
  response.json({ order: mapOrder(reloaded as Record<string, any>) });
});


// ---------------------------------------------------------------------------
// Personal payment QR code / NFC link and the amount the customer will pay
// ---------------------------------------------------------------------------

const requestLifetimeMs = 15 * 60 * 1000;

function mapRequest(row: Record<string, any> | null) {
  if (!row) return null;
  return {
    id: row.id as string,
    amountTnd: Number(row.amountTnd),
    description: (row.description ?? null) as string | null,
    orderId: (row.orderId ?? null) as string | null,
    status: row.status as "pending" | "paid" | "cancelled" | "expired",
    expired: row.status === "pending" && new Date(row.expiresAt).getTime() < Date.now(),
    paidAt: (row.paidAt ?? null) as string | null,
    expiresAt: row.expiresAt as string,
    createdAt: row.createdAt as string,
    // Before migration 20261220250000 these fields do not exist: wallet / no choice.
    method: row.status === "paid" ? ((row.collectedMethod ?? "wallet") as "wallet" | "cash" | "card") : null,
    customerChoice: (row.customerChoice ?? null) as "cash" | "card" | null,
    items: Array.isArray(row.items) ? row.items as { productId: string; name: string; unit: string; quantity: number; unitPriceTnd: number; lineTotalTnd: number }[] : [],
  };
}

router.get("/pay-point", async (request, response) => {
  const { data: existing, error } = await supabase.from("EmployeePayPoint")
    .select("token").eq("employeeUserId", request.userId).maybeSingle();
  throwDatabaseError(error, "Could not load payment QR code");
  let token = existing?.token as string | undefined;
  if (!token) {
    const { error: insertError } = await supabase.from("EmployeePayPoint")
      .insert({ employeeUserId: request.userId, token: randomBytes(18).toString("base64url") });
    // A parallel request may have created it first: read it back either way.
    if (insertError && insertError.code !== "23505") throwDatabaseError(insertError, "Could not create payment QR code");
    const { data: created, error: reloadError } = await supabase.from("EmployeePayPoint")
      .select("token").eq("employeeUserId", request.userId).maybeSingle();
    throwDatabaseError(reloadError, "Could not load payment QR code");
    token = created?.token;
  }
  if (!token) throw new Error("Could not create payment QR code: no token was stored.");
  response.json({ token, path: `/payer/e/${token}` });
});

// Shop till: find a product from its label (QR link, SKU or id), or by name.
router.get("/products/lookup", async (request, response) => {
  const code = z.string().trim().min(1).max(300).parse(request.query.code);
  const product = await findShopProduct(code);
  if (!product) throw new HttpError(404, "PRODUCT_NOT_FOUND", "No product for sale matches this code.");
  response.set("Cache-Control", "no-store");
  response.json({ product });
});

router.get("/products/search", async (request, response) => {
  const query = z.string().trim().max(60).parse(request.query.q ?? "");
  response.set("Cache-Control", "no-store");
  response.json({ products: await searchShopProducts(query) });
});

router.post("/payment-requests", async (request, response) => {
  const input = z.object({
    orderId: z.string().min(1).max(100).optional(),
    amountTnd: z.coerce.number().finite().min(0.001).max(5000).optional(),
    description: z.string().trim().max(120).optional(),
    // Scanned products: the server prices them; any amount sent with them is ignored.
    items: z.array(z.object({
      productId: z.string().min(1).max(100),
      quantity: z.coerce.number().finite().min(0.001).max(1000),
    })).min(1).max(100).optional(),
  }).refine((value) => value.orderId || value.amountTnd || value.items, { message: "Enter an amount, scan products or choose an order." })
    .parse(request.body);

  let amountTnd = input.amountTnd ?? 0;
  let description = input.description || null;
  let lines: Awaited<ReturnType<typeof priceShopCart>>["lines"] | null = null;
  if (input.items && !input.orderId) {
    const priced = await priceShopCart(input.items);
    if (priced.totalTnd < 0.001 || priced.totalTnd > 5000) {
      throw new HttpError(400, "AMOUNT_OUT_OF_RANGE", "The total must be between 0.001 and 5000 TND.");
    }
    lines = priced.lines;
    amountTnd = priced.totalTnd;
    const count = lines.length;
    description = input.description || `Vente boutique · ${count} article${count > 1 ? "s" : ""}`;
  }
  if (input.orderId) {
    const { data: order, error } = await supabase.from("Order").select(orderSelect).eq("id", input.orderId).maybeSingle();
    throwDatabaseError(error, "Could not load order");
    if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
    const mapped = mapOrder(order as Record<string, any>);
    if (mapped.status === "cancelled") throw new HttpError(409, "ORDER_CANCELLED", "This order was cancelled.");
    if (mapped.payment?.status === "paid") throw new HttpError(409, "ALREADY_PAID", "This order is already paid.");
    amountTnd = mapped.totalTnd;
    description = `Commande ${mapped.orderNumber}`;
  }

  // Only one open amount per employee: a new one replaces the previous one.
  const { error: cancelError } = await supabase.from("PaymentRequest")
    .update({ status: "cancelled" }).eq("employeeUserId", request.userId).eq("status", "pending");
  throwDatabaseError(cancelError, "Could not replace the previous amount");

  const { data: created, error: insertError } = await supabase.from("PaymentRequest").insert({
    employeeUserId: request.userId,
    amountTnd,
    description,
    orderId: input.orderId ?? null,
    expiresAt: new Date(Date.now() + requestLifetimeMs).toISOString(),
    ...(lines ? { items: lines } : {}),
  }).select("*").single();
  if (lines && insertError && /items/.test(insertError.message)) {
    throw new HttpError(503, "SHOP_MIGRATION_REQUIRED", "Apply migration 20261220260000_shop_sales.sql to sell scanned products.");
  }
  if (insertError?.code === "23505") throw new HttpError(409, "REQUEST_IN_PROGRESS", "Another amount was just created. Try again.");
  throwDatabaseError(insertError, "Could not create the amount to pay");

  await logActivity(request, {
    action: "payment_request_created",
    entityType: input.orderId ? "order" : "payment_request",
    entityId: input.orderId ?? created.id,
    summary: `Montant à payer par QR / NFC : ${amountTnd.toFixed(3)} TND${description ? ` · ${description}` : ""}`,
    details: { amountTnd, description, orderId: input.orderId ?? null },
  });
  response.status(201).json({ request: mapRequest(created) });
});

router.get("/payment-requests/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { data, error } = await supabase.from("PaymentRequest").select("*")
    .eq("id", id).eq("employeeUserId", request.userId).maybeSingle();
  throwDatabaseError(error, "Could not load the amount to pay");
  if (!data) throw new HttpError(404, "REQUEST_NOT_FOUND", "This payment does not exist.");
  let payer: string | null = null;
  if (data.paidByUserId) {
    const { data: user } = await supabase.from("User").select("firstName").eq("id", data.paidByUserId).maybeSingle();
    payer = user?.firstName ?? null;
  }
  response.set("Cache-Control", "no-store");
  response.json({ request: { ...mapRequest(data), payerFirstName: payer } });
});

// The employee confirms the customer paid in cash or by card on the terminal.
router.post("/payment-requests/:id/collect", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { method } = z.object({ method: z.enum(["cash", "card"]) }).parse(request.body);
  const { data, error } = await supabase.rpc("employee_collect_payment_request", {
    p_request_id: id,
    p_employee_id: request.userId,
    p_method: method,
  });
  if (error) {
    if (error.code === "PGRST202") {
      throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply migration 20261220250000_pay_point_cash_card.sql to record cash and card payments.");
    }
    if (error.message.includes("REQUEST_NOT_FOUND")) throw new HttpError(404, "REQUEST_NOT_FOUND", "This payment does not exist.");
    if (error.message.includes("REQUEST_NOT_PENDING")) throw new HttpError(409, "REQUEST_NOT_PENDING", "This payment is already paid or cancelled.");
    if (error.message.includes("ALREADY_PAID")) throw new HttpError(409, "ALREADY_PAID", "This order is already paid.");
    throw new Error(`Could not record the payment: ${error.message}`);
  }
  const result = data as { requestId: string; orderId: string | null; amountTnd: number; method: "cash" | "card" };
  await applyShopSaleStock(result.requestId);
  await logActivity(request, {
    action: "payment_collected",
    entityType: result.orderId ? "order" : "payment_request",
    entityId: result.orderId ?? result.requestId,
    summary: `Paiement encaissé (${method === "card" ? "carte" : "espèces"}) · ${Number(result.amountTnd).toFixed(3)} TND`,
    details: { method, amountTnd: Number(result.amountTnd), requestId: result.requestId },
  });
  const { data: row, error: reloadError } = await supabase.from("PaymentRequest").select("*").eq("id", id).maybeSingle();
  throwDatabaseError(reloadError, "Could not reload the payment");
  response.json({ request: mapRequest(row) });
});

router.post("/payment-requests/:id/cancel", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { data, error } = await supabase.from("PaymentRequest").update({ status: "cancelled" })
    .eq("id", id).eq("employeeUserId", request.userId).eq("status", "pending").select("*").maybeSingle();
  throwDatabaseError(error, "Could not cancel the amount to pay");
  if (!data) throw new HttpError(409, "REQUEST_NOT_PENDING", "This payment is no longer waiting.");
  await logActivity(request, {
    action: "payment_request_cancelled",
    entityType: "payment_request",
    entityId: id,
    summary: `Montant annulé : ${Number(data.amountTnd).toFixed(3)} TND`,
  });
  response.json({ request: mapRequest(data) });
});

export default router;
