import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireUser } from "../middleware/auth.js";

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
    deliveryZoneId: z.string().min(1),
    items: z.array(z.object({
      productId: z.string().min(1),
      quantity: z.coerce.number().finite().positive().max(100000),
    })).min(1).max(50),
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
  const { data: order, error } = await supabase.rpc("create_customer_order", {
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
    if (error.message.includes("DELIVERY_UNAVAILABLE")) {
      throw new HttpError(409, "DELIVERY_UNAVAILABLE", "Delivery is not available in the selected zone.");
    }
    if (error.message.includes("PRODUCT_UNAVAILABLE")) {
      throw new HttpError(409, "PRODUCT_UNAVAILABLE", "One or more products are no longer available.");
    }
    if (error.message.includes("INSUFFICIENT_STOCK")) {
      throw new HttpError(409, "INSUFFICIENT_STOCK", "There is not enough available stock.");
    }
    if (error.message.includes("MINIMUM_ORDER_QUANTITY")) {
      throw new HttpError(400, "MINIMUM_ORDER_QUANTITY", "An item is below its minimum order quantity.");
    }
    throw new Error(`Could not create order: ${error.message}`);
  }
  response.status(201).json({ order });
});

router.get("/orders", async (request, response) => {
  const { data, error } = await supabase.from("Order")
    .select("*, items:OrderItem(*), payments:Payment(status,amountTnd,createdAt)")
    .eq("userId", request.userId).order("createdAt", { ascending: false });
  if (error) throw new Error(`Could not load orders: ${error.message}`);
  response.json({
    orders: (data ?? []).map((order) => ({
      ...order,
      subtotalTnd: Number(order.subtotalTnd),
      deliveryFeeTnd: Number(order.deliveryFeeTnd),
      totalTnd: Number(order.totalTnd),
      items: (order.items ?? []).map((item: Record<string, unknown>) => ({
        ...item,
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
