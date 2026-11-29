ALTER TABLE public."Product"
  ADD COLUMN IF NOT EXISTS "sku" text;

CREATE UNIQUE INDEX IF NOT EXISTS "Product_sku_unique_idx"
  ON public."Product" ("sku")
  WHERE "sku" IS NOT NULL AND btrim("sku") <> '';

CREATE TABLE IF NOT EXISTS public."Promotion" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "title" text NOT NULL CHECK (length(btrim("title")) BETWEEN 2 AND 160),
  "description" text NOT NULL DEFAULT '',
  "bannerImageUrl" text,
  "discountType" text NOT NULL CHECK ("discountType" IN ('percentage', 'fixed')),
  "discountValue" numeric(12,3) NOT NULL CHECK (
    "discountValue" > 0 AND
    ("discountType" <> 'percentage' OR "discountValue" < 100)
  ),
  "startAt" timestamptz NOT NULL,
  "endAt" timestamptz,
  "isActive" boolean NOT NULL DEFAULT false,
  "isFeatured" boolean NOT NULL DEFAULT false,
  "displayPosition" text NOT NULL DEFAULT 'homepage'
    CHECK ("displayPosition" IN ('homepage', 'catalog', 'both')),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CHECK ("endAt" IS NULL OR "endAt" > "startAt")
);

CREATE TABLE IF NOT EXISTS public."PromotionProduct" (
  "promotionId" text NOT NULL REFERENCES public."Promotion" ("id") ON DELETE CASCADE,
  "productId" text NOT NULL REFERENCES public."Product" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("promotionId", "productId")
);

CREATE TABLE IF NOT EXISTS public."PromotionCategory" (
  "promotionId" text NOT NULL REFERENCES public."Promotion" ("id") ON DELETE CASCADE,
  "categoryId" text NOT NULL REFERENCES public."Category" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("promotionId", "categoryId")
);

CREATE INDEX IF NOT EXISTS "Promotion_active_schedule_idx"
  ON public."Promotion" ("isActive", "startAt", "endAt");
CREATE INDEX IF NOT EXISTS "PromotionProduct_product_idx"
  ON public."PromotionProduct" ("productId");
CREATE INDEX IF NOT EXISTS "PromotionCategory_category_idx"
  ON public."PromotionCategory" ("categoryId");

ALTER TABLE public."OrderItem"
  ADD COLUMN IF NOT EXISTS "originalUnitPriceTnd" numeric(12,3),
  ADD COLUMN IF NOT EXISTS "discountTnd" numeric(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "promotionId" text,
  ADD COLUMN IF NOT EXISTS "promotionTitle" text;

UPDATE public."OrderItem"
SET "originalUnitPriceTnd" = "unitPriceTnd"
WHERE "originalUnitPriceTnd" IS NULL;

ALTER TABLE public."Promotion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PromotionProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PromotionCategory" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public reads current promotions" ON public."Promotion";
CREATE POLICY "public reads current promotions"
  ON public."Promotion" FOR SELECT TO anon, authenticated
  USING (
    "isActive" = true
    AND "startAt" <= now()
    AND ("endAt" IS NULL OR "endAt" > now())
  );

DROP POLICY IF EXISTS "public reads current promotion products" ON public."PromotionProduct";
CREATE POLICY "public reads current promotion products"
  ON public."PromotionProduct" FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public."Promotion" p
    WHERE p."id" = "promotionId"
      AND p."isActive" = true
      AND p."startAt" <= now()
      AND (p."endAt" IS NULL OR p."endAt" > now())
  ));

DROP POLICY IF EXISTS "public reads current promotion categories" ON public."PromotionCategory";
CREATE POLICY "public reads current promotion categories"
  ON public."PromotionCategory" FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public."Promotion" p
    WHERE p."id" = "promotionId"
      AND p."isActive" = true
      AND p."startAt" <= now()
      AND (p."endAt" IS NULL OR p."endAt" > now())
  ));

GRANT SELECT ON public."Promotion", public."PromotionProduct", public."PromotionCategory"
  TO anon, authenticated;
GRANT ALL ON public."Promotion", public."PromotionProduct", public."PromotionCategory"
  TO service_role;

CREATE OR REPLACE FUNCTION public.get_product_effective_price(
  p_product_id text,
  p_at timestamptz DEFAULT now()
)
RETURNS TABLE (
  promotion_id text,
  promotion_title text,
  discount_type text,
  discount_value numeric,
  original_price_tnd numeric,
  price_tnd numeric,
  discount_tnd numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    candidate."id",
    candidate."title",
    candidate."discountType",
    candidate."discountValue",
    candidate."priceTnd",
    candidate.sale_price,
    candidate."priceTnd" - candidate.sale_price
  FROM (
    SELECT
      promotion."id",
      promotion."title",
      promotion."discountType",
      promotion."discountValue",
      product."priceTnd",
      round(
        CASE promotion."discountType"
          WHEN 'percentage' THEN product."priceTnd" * (1 - promotion."discountValue" / 100)
          ELSE product."priceTnd" - promotion."discountValue"
        END,
        3
      ) AS sale_price,
      promotion."isFeatured",
      promotion."createdAt"
    FROM public."Product" product
    JOIN public."Promotion" promotion
      ON promotion."isActive" = true
      AND promotion."startAt" <= p_at
      AND (promotion."endAt" IS NULL OR promotion."endAt" > p_at)
    WHERE product."id" = p_product_id
      AND (
        EXISTS (
          SELECT 1 FROM public."PromotionProduct" target
          WHERE target."promotionId" = promotion."id"
            AND target."productId" = product."id"
        )
        OR EXISTS (
          SELECT 1 FROM public."PromotionCategory" target
          WHERE target."promotionId" = promotion."id"
            AND target."categoryId" = product."categoryId"
        )
      )
  ) candidate
  WHERE candidate.sale_price > 0
  ORDER BY
    candidate."priceTnd" - candidate.sale_price DESC,
    candidate."isFeatured" DESC,
    candidate."createdAt" DESC,
    candidate."id"
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_product_effective_price(text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_product_effective_price(text, timestamptz)
  TO service_role;

CREATE OR REPLACE FUNCTION public.save_promotion(
  p_id text,
  p_title text,
  p_description text,
  p_banner_image_url text,
  p_discount_type text,
  p_discount_value numeric,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_is_active boolean,
  p_is_featured boolean,
  p_display_position text,
  p_product_ids text[],
  p_category_ids text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  affected_product_ids text[];
  saved_promotion public."Promotion"%ROWTYPE;
  product_id_count integer := coalesce(cardinality(p_product_ids), 0);
  category_id_count integer := coalesce(cardinality(p_category_ids), 0);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('marcheo-promotion-write')::bigint);

  IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 2 AND 160
     OR p_discount_type IS NULL OR p_discount_type NOT IN ('percentage', 'fixed')
     OR p_discount_value IS NULL OR p_discount_value <= 0
     OR (p_discount_type = 'percentage' AND p_discount_value >= 100)
     OR p_start_at IS NULL
     OR (p_end_at IS NOT NULL AND p_end_at <= p_start_at)
     OR p_display_position IS NULL OR p_display_position NOT IN ('homepage', 'catalog', 'both')
     OR product_id_count + category_id_count = 0 THEN
    RAISE EXCEPTION 'INVALID_PROMOTION';
  END IF;

  IF p_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."Promotion" WHERE "id" = p_id
  ) THEN
    RAISE EXCEPTION 'PROMOTION_NOT_FOUND';
  END IF;

  IF product_id_count <> (
    SELECT count(DISTINCT requested.product_id)
    FROM unnest(coalesce(p_product_ids, ARRAY[]::text[])) requested(product_id)
    JOIN public."Product" product ON product."id" = requested.product_id
  ) OR category_id_count <> (
    SELECT count(DISTINCT requested.category_id)
    FROM unnest(coalesce(p_category_ids, ARRAY[]::text[])) requested(category_id)
    JOIN public."Category" category ON category."id" = requested.category_id
  ) THEN
    RAISE EXCEPTION 'PROMOTION_TARGET_NOT_FOUND';
  END IF;

  SELECT array_agg(DISTINCT product."id")
  INTO affected_product_ids
  FROM public."Product" product
  WHERE product."id" = ANY(coalesce(p_product_ids, ARRAY[]::text[]))
     OR product."categoryId" = ANY(coalesce(p_category_ids, ARRAY[]::text[]));

  IF EXISTS (
    SELECT 1 FROM public."Product" product
    WHERE product."id" = ANY(coalesce(affected_product_ids, ARRAY[]::text[]))
      AND round(
        CASE p_discount_type
          WHEN 'percentage' THEN product."priceTnd" * (1 - p_discount_value / 100)
          ELSE product."priceTnd" - p_discount_value
        END,
        3
      ) <= 0
  ) THEN
    RAISE EXCEPTION 'PROMOTION_DISCOUNT_TOO_HIGH';
  END IF;

  IF p_is_active AND EXISTS (
    SELECT 1
    FROM public."Promotion" existing
    WHERE existing."isActive" = true
      AND (p_id IS NULL OR existing."id" <> p_id)
      AND existing."startAt" < coalesce(p_end_at, 'infinity'::timestamptz)
      AND coalesce(existing."endAt", 'infinity'::timestamptz) > p_start_at
      AND (
        EXISTS (
          SELECT 1
          FROM public."PromotionProduct" target
          WHERE target."promotionId" = existing."id"
            AND target."productId" = ANY(coalesce(affected_product_ids, ARRAY[]::text[]))
        )
        OR EXISTS (
          SELECT 1
          FROM public."PromotionCategory" target
          WHERE target."promotionId" = existing."id"
            AND target."categoryId" = ANY(coalesce(p_category_ids, ARRAY[]::text[]))
        )
        OR EXISTS (
          SELECT 1
          FROM public."PromotionCategory" target
          JOIN public."Product" product ON product."categoryId" = target."categoryId"
          WHERE target."promotionId" = existing."id"
            AND product."id" = ANY(coalesce(p_product_ids, ARRAY[]::text[]))
        )
      )
  ) THEN
    RAISE EXCEPTION 'PROMOTION_CONFLICT';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public."Promotion" (
      "id", "title", "description", "bannerImageUrl", "discountType", "discountValue",
      "startAt", "endAt", "isActive", "isFeatured", "displayPosition", "createdAt", "updatedAt"
    ) VALUES (
      gen_random_uuid()::text, btrim(p_title), coalesce(p_description, ''), p_banner_image_url,
      p_discount_type, p_discount_value, p_start_at, p_end_at, p_is_active, p_is_featured,
      p_display_position, now(), now()
    )
    RETURNING * INTO saved_promotion;
  ELSE
    UPDATE public."Promotion"
    SET "title" = btrim(p_title),
        "description" = coalesce(p_description, ''),
        "bannerImageUrl" = p_banner_image_url,
        "discountType" = p_discount_type,
        "discountValue" = p_discount_value,
        "startAt" = p_start_at,
        "endAt" = p_end_at,
        "isActive" = p_is_active,
        "isFeatured" = p_is_featured,
        "displayPosition" = p_display_position,
        "updatedAt" = now()
    WHERE "id" = p_id
    RETURNING * INTO saved_promotion;
  END IF;

  DELETE FROM public."PromotionProduct" WHERE "promotionId" = saved_promotion."id";
  DELETE FROM public."PromotionCategory" WHERE "promotionId" = saved_promotion."id";
  INSERT INTO public."PromotionProduct" ("promotionId", "productId")
    SELECT saved_promotion."id", target.product_id
    FROM (SELECT DISTINCT unnest(coalesce(p_product_ids, ARRAY[]::text[])) AS product_id) target;
  INSERT INTO public."PromotionCategory" ("promotionId", "categoryId")
    SELECT saved_promotion."id", target.category_id
    FROM (SELECT DISTINCT unnest(coalesce(p_category_ids, ARRAY[]::text[])) AS category_id) target;

  RETURN to_jsonb(saved_promotion);
END;
$$;

REVOKE ALL ON FUNCTION public.save_promotion(
  text, text, text, text, text, numeric, timestamptz, timestamptz,
  boolean, boolean, text, text[], text[]
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_promotion(
  text, text, text, text, text, numeric, timestamptz, timestamptz,
  boolean, boolean, text, text[], text[]
) TO service_role;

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
    'deliveryFeeTnd', zone_row."feeTnd",
    'totalTnd', order_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_order(text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_order(text, text, text, jsonb)
  TO service_role;

NOTIFY pgrst, 'reload schema';
