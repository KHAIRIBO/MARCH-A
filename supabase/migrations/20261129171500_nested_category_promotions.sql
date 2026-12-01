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
    JOIN public."Category" product_category
      ON product_category."id" = product."categoryId"
    WHERE product."id" = p_product_id
      AND (
        EXISTS (
          SELECT 1 FROM public."PromotionProduct" target
          WHERE target."promotionId" = promotion."id"
            AND target."productId" = product."id"
        )
        OR EXISTS (
          SELECT 1
          FROM public."PromotionCategory" target
          JOIN public."Category" target_category
            ON target_category."id" = target."categoryId"
          WHERE target."promotionId" = promotion."id"
            AND target_category."id" IN (product_category."id", product_category."parentId")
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
  JOIN public."Category" product_category
    ON product_category."id" = product."categoryId"
  WHERE product."id" = ANY(coalesce(p_product_ids, ARRAY[]::text[]))
     OR EXISTS (
       SELECT 1
       FROM public."Category" target_category
       WHERE target_category."id" = ANY(coalesce(p_category_ids, ARRAY[]::text[]))
         AND target_category."id" IN (product_category."id", product_category."parentId")
     );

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
          JOIN public."Category" target_category
            ON target_category."id" = target."categoryId"
          JOIN public."Product" affected_product
            ON affected_product."id" = ANY(coalesce(affected_product_ids, ARRAY[]::text[]))
          JOIN public."Category" affected_category
            ON affected_category."id" = affected_product."categoryId"
          WHERE target."promotionId" = existing."id"
            AND target_category."id" IN (affected_category."id", affected_category."parentId")
        )
        OR EXISTS (
          SELECT 1
          FROM public."PromotionCategory" target
          JOIN public."Category" existing_category
            ON existing_category."id" = target."categoryId"
          JOIN public."Category" requested_category
            ON requested_category."id" = ANY(coalesce(p_category_ids, ARRAY[]::text[]))
          WHERE target."promotionId" = existing."id"
            AND (
              existing_category."id" IN (
                requested_category."id",
                requested_category."parentId"
              )
              OR existing_category."parentId" = requested_category."id"
            )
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

REVOKE ALL ON FUNCTION public.get_product_effective_price(text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_product_effective_price(text, timestamptz)
  TO service_role;

REVOKE ALL ON FUNCTION public.save_promotion(
  text, text, text, text, text, numeric, timestamptz, timestamptz,
  boolean, boolean, text, text[], text[]
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_promotion(
  text, text, text, text, text, numeric, timestamptz, timestamptz,
  boolean, boolean, text, text[], text[]
) TO service_role;
