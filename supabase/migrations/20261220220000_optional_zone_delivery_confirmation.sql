-- MARCHA: delivery zone optional at checkout; the delivery employee confirms
-- "delivered" or "not delivered" (with a reason). Additive only: no data is deleted.
-- Rollback notes at the end of the file.

-- ---------------------------------------------------------------------------
-- 1. Order columns
-- ---------------------------------------------------------------------------
ALTER TABLE public."Order" ALTER COLUMN "deliveryZoneId" DROP NOT NULL;
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "deliveredAt" timestamptz;
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "deliveredByUserId" text;
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "deliveryFailedAt" timestamptz;
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "deliveryFailureReason" text;
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "deliveryAttempts" integer NOT NULL DEFAULT 0;
-- How the customer chose to pay on the payment page after confirming the order.
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "paymentPreference" text;
ALTER TABLE public."Order" DROP CONSTRAINT IF EXISTS "Order_paymentPreference_check";
ALTER TABLE public."Order" ADD CONSTRAINT "Order_paymentPreference_check"
  CHECK ("paymentPreference" IS NULL OR "paymentPreference" IN ('wallet', 'qr_nfc', 'card_terminal', 'cash'));

-- ---------------------------------------------------------------------------
-- 2. create_customer_order: the zone is optional (no zone = no delivery fee).
--    Same signature and behaviour otherwise; a zone that is given must be active.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_customer_order(
  p_user_id text,
  p_address_id text,
  p_delivery_zone_id text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  item_row record;
  product_row public."Product"%ROWTYPE;
  inventory_row public."Inventory"%ROWTYPE;
  address_row public."Address"%ROWTYPE;
  zone_row public."DeliveryZone"%ROWTYPE;
  zone_id text := NULLIF(trim(COALESCE(p_delivery_zone_id, '')), '');
  delivery_fee numeric(12,3) := 0;
  promotion_row record;
  order_id text := gen_random_uuid()::text;
  order_number text := 'MCH-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  order_subtotal numeric(12,3) := 0;
  order_total numeric(12,3);
  unit_price numeric(12,3);
  original_unit_price numeric(12,3);
  promotion_id text;
  promotion_title text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('marcheo-promotion-write')::bigint);

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one order item is required';
  END IF;

  SELECT * INTO address_row FROM public."Address"
  WHERE "id" = p_address_id AND "userId" = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ADDRESS'; END IF;

  IF zone_id IS NOT NULL THEN
    SELECT * INTO zone_row FROM public."DeliveryZone"
    WHERE "id" = zone_id AND "isActive" = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_UNAVAILABLE'; END IF;
    delivery_fee := zone_row."feeTnd";
  END IF;

  FOR item_row IN
    SELECT item->>'productId' AS product_id, sum((item->>'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(p_items) AS item
    GROUP BY item->>'productId'
  LOOP
    SELECT p.* INTO product_row
    FROM public."Product" p
    LEFT JOIN public."Supplier" s ON s."id" = p."supplierId"
    WHERE p."id" = item_row.product_id
      AND p."status" = 'published'
      AND (p."source" = 'marcha_direct' OR s."status" = 'approved')
    FOR UPDATE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
    IF item_row.quantity < product_row."minOrderQty" THEN
      RAISE EXCEPTION 'MINIMUM_ORDER_QUANTITY';
    END IF;

    SELECT * INTO inventory_row FROM public."Inventory"
    WHERE "productId" = product_row."id" FOR UPDATE;
    IF NOT FOUND OR inventory_row."quantity" - inventory_row."reservedQty" < item_row.quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK';
    END IF;

    original_unit_price := product_row."priceTnd";
    unit_price := original_unit_price;
    promotion_id := NULL;
    promotion_title := NULL;
    SELECT * INTO promotion_row
    FROM public.get_product_effective_price(product_row."id", now());
    IF FOUND THEN
      unit_price := promotion_row.price_tnd;
      promotion_id := promotion_row.promotion_id;
      promotion_title := promotion_row.promotion_title;
    END IF;
    order_subtotal := order_subtotal + unit_price * item_row.quantity;
  END LOOP;

  order_total := order_subtotal + delivery_fee;
  INSERT INTO public."Order" (
    "id", "orderNumber", "userId", "addressId", "deliveryZoneId", "status",
    "subtotalTnd", "deliveryFeeTnd", "totalTnd", "createdAt", "updatedAt"
  ) VALUES (
    order_id, order_number, p_user_id, p_address_id, zone_id, 'pending',
    order_subtotal, delivery_fee, order_total, now(), now()
  );

  FOR item_row IN
    SELECT item->>'productId' AS product_id, sum((item->>'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(p_items) AS item
    GROUP BY item->>'productId'
  LOOP
    SELECT p.* INTO product_row FROM public."Product" p WHERE p."id" = item_row.product_id;
    SELECT * INTO inventory_row FROM public."Inventory"
    WHERE "productId" = product_row."id" FOR UPDATE;

    original_unit_price := product_row."priceTnd";
    unit_price := original_unit_price;
    promotion_id := NULL;
    promotion_title := NULL;
    SELECT * INTO promotion_row
    FROM public.get_product_effective_price(product_row."id", now());
    IF FOUND THEN
      unit_price := promotion_row.price_tnd;
      promotion_id := promotion_row.promotion_id;
      promotion_title := promotion_row.promotion_title;
    END IF;

    INSERT INTO public."OrderItem" (
      "id", "orderId", "productId", "productName", "unit", "quantity",
      "unitPriceTnd", "lineTotalTnd", "originalUnitPriceTnd", "discountTnd",
      "promotionId", "promotionTitle", "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid()::text, order_id, product_row."id", product_row."name",
      product_row."unit", item_row.quantity, unit_price,
      unit_price * item_row.quantity, original_unit_price,
      original_unit_price - unit_price, promotion_id, promotion_title, now(), now()
    );

    UPDATE public."Inventory"
    SET "reservedQty" = "reservedQty" + item_row.quantity, "updatedAt" = now()
    WHERE "id" = inventory_row."id";

    INSERT INTO public."InventoryMovement" (
      "id", "inventoryId", "type", "quantityDelta", "reservedDelta", "reference", "note", "createdAt"
    ) VALUES (
      gen_random_uuid()::text, inventory_row."id", 'reservation', 0,
      item_row.quantity, order_number, 'Stock reserved for a new order', now()
    );
  END LOOP;

  INSERT INTO public."Payment" (
    "id", "orderId", "amountTnd", "status", "provider", "createdAt", "updatedAt"
  ) VALUES (
    gen_random_uuid()::text, order_id, order_total, 'pending', 'cash_on_delivery', now(), now()
  );

  RETURN jsonb_build_object(
    'id', order_id,
    'orderNumber', order_number,
    'status', 'pending',
    'subtotalTnd', order_subtotal,
    'deliveryFeeTnd', delivery_fee,
    'totalTnd', order_total
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. The delivery employee confirms: delivered, or not delivered with a reason.
--    "Delivered" works from any open status (the admin preparation steps are
--    optional): the stock reservation becomes a sale, exactly as before.
--    "Not delivered" keeps the order open and records the attempt.
--    p_employee_id comes from the signed-in session on the server.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.employee_confirm_delivery(
  p_order_id text,
  p_employee_id text,
  p_delivered boolean,
  p_reason text,
  p_is_admin boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  order_row public."Order"%ROWTYPE;
  reason text := NULLIF(left(trim(COALESCE(p_reason, '')), 200), '');
BEGIN
  SELECT * INTO order_row FROM public."Order" WHERE "id" = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF order_row."status"::text = 'cancelled' THEN RAISE EXCEPTION 'ORDER_CANCELLED'; END IF;
  IF order_row."status"::text = 'delivered' THEN RAISE EXCEPTION 'ALREADY_DELIVERED'; END IF;
  IF NOT p_is_admin AND order_row."assignedEmployeeId" IS NOT NULL AND order_row."assignedEmployeeId" <> p_employee_id THEN
    RAISE EXCEPTION 'ORDER_ASSIGNED_TO_OTHER';
  END IF;

  IF p_delivered THEN
    IF order_row."status"::text IN ('pending', 'confirmed', 'preparing') THEN
      UPDATE public."Order" SET "status" = 'ready'::public."OrderStatus", "updatedAt" = now()
      WHERE "id" = p_order_id;
    END IF;
    PERFORM public.transition_order_status(p_order_id, 'delivered');
    UPDATE public."Order"
    SET "deliveredAt" = now(),
        "deliveredByUserId" = p_employee_id,
        "assignedEmployeeId" = COALESCE("assignedEmployeeId", p_employee_id),
        "deliveryAttempts" = "deliveryAttempts" + 1,
        "updatedAt" = now()
    WHERE "id" = p_order_id;
  ELSE
    IF reason IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    UPDATE public."Order"
    SET "deliveryFailedAt" = now(),
        "deliveryFailureReason" = reason,
        "assignedEmployeeId" = COALESCE("assignedEmployeeId", p_employee_id),
        "deliveryAttempts" = "deliveryAttempts" + 1,
        "updatedAt" = now()
    WHERE "id" = p_order_id;
  END IF;

  SELECT * INTO order_row FROM public."Order" WHERE "id" = p_order_id;
  RETURN jsonb_build_object(
    'id', order_row."id",
    'orderNumber', order_row."orderNumber",
    'userId', order_row."userId",
    'status', order_row."status"::text,
    'delivered', p_delivered,
    'reason', reason,
    'attempts', order_row."deliveryAttempts"
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_order(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.employee_confirm_delivery(text, text, boolean, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_order(text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.employee_confirm_delivery(text, text, boolean, text, boolean) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Rollback (manual, only if needed):
--   DROP FUNCTION public.employee_confirm_delivery(text, text, boolean, text, boolean);
--   Re-run the create_customer_order part of 20261129170000_products_promotions.sql
--   to require a zone again. Keep the new Order columns (they may hold data), and
--   only restore NOT NULL on "deliveryZoneId" if no order has an empty zone.
-- ---------------------------------------------------------------------------
