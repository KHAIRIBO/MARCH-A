ALTER TABLE public."Product"
  ADD COLUMN IF NOT EXISTS "imageStatus" text NOT NULL DEFAULT 'missing',
  ADD COLUMN IF NOT EXISTS "priceStatus" text NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS "categoryStatus" text NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS "priceSourceName" text,
  ADD COLUMN IF NOT EXISTS "priceSourceUrl" text,
  ADD COLUMN IF NOT EXISTS "pricePackageSize" text,
  ADD COLUMN IF NOT EXISTS "priceVerifiedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "imageSourceName" text,
  ADD COLUMN IF NOT EXISTS "imageSourceUrl" text,
  ADD COLUMN IF NOT EXISTS "imageUsageRights" text,
  ADD COLUMN IF NOT EXISTS "imageVerifiedAt" timestamptz,
  ADD COLUMN IF NOT EXISTS "lastVerifiedAt" timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Product_imageStatus_check'
  ) THEN
    ALTER TABLE public."Product"
      ADD CONSTRAINT "Product_imageStatus_check"
      CHECK ("imageStatus" IN ('missing', 'unverified', 'verified', 'needs_review')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Product_priceStatus_check'
  ) THEN
    ALTER TABLE public."Product"
      ADD CONSTRAINT "Product_priceStatus_check"
      CHECK ("priceStatus" IN ('unverified', 'verified', 'needs_review')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Product_categoryStatus_check'
  ) THEN
    ALTER TABLE public."Product"
      ADD CONSTRAINT "Product_categoryStatus_check"
      CHECK ("categoryStatus" IN ('unverified', 'verified', 'needs_review')) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public."Product" VALIDATE CONSTRAINT "Product_imageStatus_check";
ALTER TABLE public."Product" VALIDATE CONSTRAINT "Product_priceStatus_check";
ALTER TABLE public."Product" VALIDATE CONSTRAINT "Product_categoryStatus_check";

UPDATE public."Product" AS product
SET "imageStatus" = CASE
  WHEN EXISTS (
    SELECT 1 FROM public."ProductImage" AS image WHERE image."productId" = product."id"
  ) THEN 'unverified'
  ELSE 'missing'
END
WHERE product."imageStatus" = 'missing';

UPDATE public."Product" AS product
SET "status" = 'draft', "updatedAt" = now()
WHERE product."status" = 'published'
  AND NOT EXISTS (
    SELECT 1 FROM public."ProductImage" AS image WHERE image."productId" = product."id"
  );

CREATE OR REPLACE FUNCTION public.has_product_image(p_product_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."ProductImage"
    WHERE "productId" = p_product_id
  );
$$;

REVOKE ALL ON FUNCTION public.has_product_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_product_image(text) TO anon, authenticated;

DROP POLICY IF EXISTS "public reads published products" ON public."Product";
CREATE POLICY "public reads published products"
  ON public."Product" FOR SELECT TO anon, authenticated
  USING (
    "status" = 'published'
    AND "imageStatus" = 'verified'
    AND "priceStatus" = 'verified'
    AND "categoryStatus" = 'verified'
    AND "priceTnd" > 0
    AND public.has_product_image("id")
    AND EXISTS (
      SELECT 1 FROM public."Category" category
      WHERE category."id" = "Product"."categoryId" AND category."isVisible" = true
    )
    AND ("source" = 'marcha_direct' OR public.is_approved_marketplace_supplier("supplierId"))
  );

DROP POLICY IF EXISTS "public reads images for published products" ON public."ProductImage";
CREATE POLICY "public reads images for published products"
  ON public."ProductImage" FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public."Product" product
    WHERE product."id" = "productId"
      AND product."status" = 'published'
      AND product."imageStatus" = 'verified'
      AND product."priceStatus" = 'verified'
      AND product."categoryStatus" = 'verified'
      AND (product."source" = 'marcha_direct' OR public.is_approved_marketplace_supplier(product."supplierId"))
  ));

DROP POLICY IF EXISTS "public reads inventory for published products" ON public."Inventory";
CREATE POLICY "public reads inventory for published products"
  ON public."Inventory" FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1 FROM public."Product" product
    WHERE product."id" = "productId"
      AND product."status" = 'published'
      AND product."imageStatus" = 'verified'
      AND product."priceStatus" = 'verified'
      AND product."categoryStatus" = 'verified'
      AND (product."source" = 'marcha_direct' OR public.is_approved_marketplace_supplier(product."supplierId"))
  ));

CREATE INDEX IF NOT EXISTS "Product_catalogue_verification_idx"
  ON public."Product" ("status", "imageStatus", "priceStatus", "categoryStatus");
