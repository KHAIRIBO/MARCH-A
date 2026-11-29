ALTER TABLE public."Product"
  ADD COLUMN IF NOT EXISTS "isFeatured" boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Product_isFeatured_status_idx"
  ON public."Product" ("isFeatured", "status");

ALTER TABLE public."Role" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserRole" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Category" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Supplier" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ProductImage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Inventory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."InventoryMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Address" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DeliveryZone" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."OrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Review" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Setting" ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_approved_marketplace_supplier(p_supplier_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."Supplier"
    WHERE "id" = p_supplier_id AND "status" = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_approved_marketplace_supplier(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_approved_marketplace_supplier(text) TO anon, authenticated;

DROP POLICY IF EXISTS "public reads visible categories" ON public."Category";
CREATE POLICY "public reads visible categories"
  ON public."Category" FOR SELECT TO anon, authenticated
  USING ("isVisible" = true);

DROP POLICY IF EXISTS "public reads published products" ON public."Product";
CREATE POLICY "public reads published products"
  ON public."Product" FOR SELECT TO anon, authenticated
  USING (
    "status" = 'published'
    AND ("source" = 'marcha_direct' OR public.is_approved_marketplace_supplier("supplierId"))
  );

DROP POLICY IF EXISTS "public reads images for published products" ON public."ProductImage";
CREATE POLICY "public reads images for published products"
  ON public."ProductImage" FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public."Product" p
    WHERE p."id" = "productId" AND p."status" = 'published'
      AND (p."source" = 'marcha_direct' OR public.is_approved_marketplace_supplier(p."supplierId"))
  ));

DROP POLICY IF EXISTS "public reads inventory for published products" ON public."Inventory";
CREATE POLICY "public reads inventory for published products"
  ON public."Inventory" FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public."Product" p
    WHERE p."id" = "productId" AND p."status" = 'published'
      AND (p."source" = 'marcha_direct' OR public.is_approved_marketplace_supplier(p."supplierId"))
  ));

CREATE OR REPLACE FUNCTION public.transition_order_status(p_order_id text, p_new_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  order_row public."Order"%ROWTYPE;
  item_row record;
  inventory_row public."Inventory"%ROWTYPE;
  allowed boolean := false;
BEGIN
  SELECT * INTO order_row FROM public."Order"
  WHERE "id" = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  allowed := CASE order_row."status"::text
    WHEN 'pending' THEN p_new_status IN ('confirmed', 'cancelled')
    WHEN 'confirmed' THEN p_new_status IN ('preparing', 'cancelled')
    WHEN 'preparing' THEN p_new_status IN ('ready', 'cancelled')
    WHEN 'ready' THEN p_new_status IN ('out_for_delivery', 'delivered', 'cancelled')
    WHEN 'out_for_delivery' THEN p_new_status IN ('delivered', 'cancelled')
    ELSE false
  END;
  IF NOT allowed THEN RAISE EXCEPTION 'INVALID_ORDER_TRANSITION'; END IF;

  IF p_new_status IN ('delivered', 'cancelled') THEN
    FOR item_row IN SELECT * FROM public."OrderItem" WHERE "orderId" = p_order_id LOOP
      IF item_row."productId" IS NULL THEN CONTINUE; END IF;
      SELECT * INTO inventory_row FROM public."Inventory"
      WHERE "productId" = item_row."productId" FOR UPDATE;
      IF NOT FOUND OR inventory_row."reservedQty" < item_row."quantity" THEN
        RAISE EXCEPTION 'ORDER_RESERVATION_MISSING';
      END IF;

      UPDATE public."Inventory"
      SET "quantity" = CASE WHEN p_new_status = 'delivered'
                            THEN "quantity" - item_row."quantity" ELSE "quantity" END,
          "reservedQty" = "reservedQty" - item_row."quantity",
          "updatedAt" = now()
      WHERE "id" = inventory_row."id";

      INSERT INTO public."InventoryMovement" (
        "id", "inventoryId", "type", "quantityDelta", "reservedDelta", "reference", "note", "createdAt"
      ) VALUES (
        gen_random_uuid()::text,
        inventory_row."id",
        CASE WHEN p_new_status = 'delivered' THEN 'sale'::public."InventoryMovementType"
             ELSE 'release'::public."InventoryMovementType" END,
        CASE WHEN p_new_status = 'delivered' THEN -item_row."quantity" ELSE 0 END,
        -item_row."quantity",
        order_row."orderNumber",
        CASE WHEN p_new_status = 'delivered' THEN 'Order delivered' ELSE 'Order cancelled' END,
        now()
      );
    END LOOP;
  END IF;

  UPDATE public."Order"
  SET "status" = p_new_status::public."OrderStatus", "updatedAt" = now()
  WHERE "id" = p_order_id
  RETURNING * INTO order_row;

  RETURN to_jsonb(order_row);
END;
$$;

REVOKE ALL ON FUNCTION public.transition_order_status(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_order_status(text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
