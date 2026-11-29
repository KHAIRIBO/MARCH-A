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
  order_id text := gen_random_uuid()::text;
  order_number text := 'MCH-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  order_subtotal numeric(12,3) := 0;
  order_total numeric(12,3);
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one order item is required';
  END IF;

  SELECT * INTO address_row FROM public."Address"
  WHERE "id" = p_address_id AND "userId" = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_ADDRESS'; END IF;

  SELECT * INTO zone_row FROM public."DeliveryZone"
  WHERE "id" = p_delivery_zone_id AND "isActive" = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'DELIVERY_UNAVAILABLE'; END IF;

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
      AND (p."source" = 'marcha_direct' OR s."status" = 'approved');
    IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
    IF item_row.quantity < product_row."minOrderQty" THEN
      RAISE EXCEPTION 'MINIMUM_ORDER_QUANTITY';
    END IF;

    SELECT * INTO inventory_row FROM public."Inventory"
    WHERE "productId" = product_row."id" FOR UPDATE;
    IF NOT FOUND OR inventory_row."quantity" - inventory_row."reservedQty" < item_row.quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK';
    END IF;
    order_subtotal := order_subtotal + product_row."priceTnd" * item_row.quantity;
  END LOOP;

  order_total := order_subtotal + zone_row."feeTnd";
  INSERT INTO public."Order" (
    "id", "orderNumber", "userId", "addressId", "deliveryZoneId", "status",
    "subtotalTnd", "deliveryFeeTnd", "totalTnd", "createdAt", "updatedAt"
  ) VALUES (
    order_id, order_number, p_user_id, p_address_id, p_delivery_zone_id, 'pending',
    order_subtotal, zone_row."feeTnd", order_total, now(), now()
  );

  FOR item_row IN
    SELECT item->>'productId' AS product_id, sum((item->>'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(p_items) AS item
    GROUP BY item->>'productId'
  LOOP
    SELECT p.* INTO product_row FROM public."Product" p WHERE p."id" = item_row.product_id;
    SELECT * INTO inventory_row FROM public."Inventory"
    WHERE "productId" = product_row."id" FOR UPDATE;

    INSERT INTO public."OrderItem" (
      "id", "orderId", "productId", "productName", "unit", "quantity",
      "unitPriceTnd", "lineTotalTnd", "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid()::text, order_id, product_row."id", product_row."name",
      product_row."unit", item_row.quantity, product_row."priceTnd",
      product_row."priceTnd" * item_row.quantity, now(), now()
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
    'deliveryFeeTnd', zone_row."feeTnd",
    'totalTnd', order_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_order(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_order(text, text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
