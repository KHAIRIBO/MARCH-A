-- MARCHA: shop sales by product scan. The till sends the scanned products; the server
-- prices them (current price, promotions included) and keeps the lines on the payment.
-- Once the sale is paid, the stock is taken out once (stockAppliedAt).
-- Additive only: no data is changed or deleted. Rollback notes at the end.

ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "items" jsonb;
ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "stockAppliedAt" timestamptz;

-- Takes the sold quantities out of stock for a paid shop sale. Safe to call several
-- times: it only acts once. Stock never goes below what online orders have reserved.
CREATE OR REPLACE FUNCTION public.apply_shop_sale_stock(p_request_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  request_row public."PaymentRequest"%ROWTYPE;
  line jsonb;
  inventory_row public."Inventory"%ROWTYPE;
  sold numeric;
  new_quantity numeric;
  moved integer := 0;
BEGIN
  SELECT * INTO request_row FROM public."PaymentRequest" WHERE "id" = p_request_id FOR UPDATE;
  IF NOT FOUND OR request_row."status" <> 'paid' OR request_row."items" IS NULL
     OR request_row."stockAppliedAt" IS NOT NULL OR request_row."orderId" IS NOT NULL THEN
    RETURN 0;
  END IF;

  FOR line IN SELECT * FROM jsonb_array_elements(request_row."items") LOOP
    sold := COALESCE((line->>'quantity')::numeric, 0);
    CONTINUE WHEN sold <= 0;
    SELECT * INTO inventory_row FROM public."Inventory" WHERE "productId" = line->>'productId' FOR UPDATE;
    CONTINUE WHEN NOT FOUND;
    new_quantity := GREATEST(inventory_row."quantity" - sold, inventory_row."reservedQty", 0);
    UPDATE public."Inventory" SET "quantity" = new_quantity, "updatedAt" = now() WHERE "id" = inventory_row."id";
    INSERT INTO public."InventoryMovement" (
      "id", "inventoryId", "type", "quantityDelta", "reservedDelta", "reference", "note", "createdAt"
    ) VALUES (
      gen_random_uuid()::text, inventory_row."id", 'sale', new_quantity - inventory_row."quantity", 0,
      'MAR-' || upper(left(replace(request_row."id", '-', ''), 8)), 'Vente en boutique (scan)', now()
    );
    moved := moved + 1;
  END LOOP;

  UPDATE public."PaymentRequest" SET "stockAppliedAt" = now() WHERE "id" = request_row."id";
  RETURN moved;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_shop_sale_stock(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_shop_sale_stock(text) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Rollback (manual, only if needed):
--   DROP FUNCTION public.apply_shop_sale_stock(text);
--   Keep the "items" and "stockAppliedAt" columns: they describe past sales.
-- ---------------------------------------------------------------------------
