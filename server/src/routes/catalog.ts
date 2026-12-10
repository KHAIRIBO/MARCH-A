import { Router } from "express";
import { z } from "zod";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { loadPromotions, priceWithPromotion, type PromotionRecord } from "../promotion-pricing.js";
import { getVerifiedAvailableQuantity } from "../product-readiness.js";

const router = Router();

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  parentId: string | null;
  isVisible: boolean;
  sortOrder: number;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  description: string;
  categoryId: string;
  priceTnd: number;
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  origin: string | null;
  source: "marcha_direct" | "marketplace";
  supplierId: string | null;
  status: string;
  imageStatus: string;
  priceStatus: string;
  categoryStatus: string;
  pricePackageSize: string | null;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  category: { id: string; name: string; slug: string; parentId: string | null; isVisible: boolean } | null;
  supplier: { id: string; name: string; status: string } | null;
  inventory: { id: string; quantity: number; reservedQty: number; lowStockAt: number } | null;
  images: { id: string; url: string; altText: string | null; sortOrder: number }[];
};

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().optional(),
  categorySlug: z.string().trim().max(120).optional(),
  sort: z.enum(["featured", "name", "price", "newest"]).default("newest"),
  minPrice: z.coerce.number().finite().min(0).optional(),
  maxPrice: z.coerce.number().finite().min(0).optional(),
  promotionsOnly: z.enum(["true", "false"]).optional(),
}).superRefine((query, context) => {
  if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
    context.addIssue({ code: "custom", path: ["maxPrice"], message: "Maximum price must be greater than or equal to minimum price." });
  }
});

function verifiedOrigin(origin: string | null | undefined): string | null {
  const value = origin?.trim();
  const normalized = value?.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
  if (!value || !normalized || ["a verifier", "unknown", "inconnu"].includes(normalized)) return null;
  return value;
}

function publicDescription(description: string | null | undefined): string {
  const value = description?.trim() ?? "";
  if (/^(prix de référence|source:|stock physique|stock saisi|origine détaillée)/i.test(value)) return "";
  return value;
}

export function mapProduct(product: ProductRow, promotions: PromotionRecord[] = [], stockVerified = false) {
  const availableQuantity = getVerifiedAvailableQuantity(
    Number(product.inventory?.quantity ?? 0),
    Number(product.inventory?.reservedQty ?? 0),
    stockVerified,
  );
  const pricing = priceWithPromotion({
    ...product,
    parentCategoryId: product.category?.parentId,
  }, promotions);
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    description: publicDescription(product.description),
    category: product.category,
    priceTnd: pricing.priceTnd,
    regularPriceTnd: pricing.regularPriceTnd,
    discountTnd: pricing.discountTnd,
    promotion: pricing.promotion,
    unit: product.unit,
    minOrderQty: Number(product.minOrderQty),
    origin: verifiedOrigin(product.origin),
    packageSize: product.pricePackageSize,
    source: product.source,
    supplier: product.supplier,
    status: product.status,
    isFeatured: product.isFeatured,
    availableQuantity,
    lowStockAt: Number(product.inventory?.lowStockAt ?? 0),
    availability: availableQuantity === 0 ? "out_of_stock" : availableQuantity <= Number(product.inventory?.lowStockAt ?? 0) ? "low_stock" : "in_stock",
    images: product.images ?? [],
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

async function loadVerifiedStockIds(inventoryIds: string[]): Promise<Set<string>> {
  if (inventoryIds.length === 0) return new Set();
  const { data, error } = await supabase.from("InventoryMovement")
    .select("inventoryId")
    .in("inventoryId", inventoryIds)
    .in("type", ["received", "adjustment"]);
  if (error) throw new Error(`Could not verify product stock: ${error.message}`);
  return new Set((data ?? []).map((movement) => movement.inventoryId as string));
}

router.get("/launch-status", async (_request, response) => {
  const { data, error } = await supabase.from("Setting").select("value").eq("key", "launch").maybeSingle();
  if (error) throw new Error(`Could not load launch status: ${error.message}`);
  const value = (data?.value ?? {}) as { enabled?: boolean; message?: string };
  response.json({ launched: value.enabled ?? true, message: value.message ?? "" });
});

router.get("/categories", async (_request, response) => {
  const [{ data: categories, error }, { data: products, error: productError }] = await Promise.all([
    supabase.from("Category").select("*").eq("isVisible", true).order("sortOrder").order("name"),
    supabase.from("Product")
      .select("categoryId,source,imageStatus,priceStatus,categoryStatus,images:ProductImage(id),supplier:Supplier(status)")
      .eq("status", "published"),
  ]);
  if (error) throw new Error(`Could not load categories: ${error.message}`);
  if (productError) throw new Error(`Could not count published products: ${productError.message}`);
  const counts = new Map<string, number>();
  const categoriesById = new Map(((categories ?? []) as CategoryRow[]).map((category) => [category.id, category]));
  for (const product of products ?? []) {
    const supplier = Array.isArray(product.supplier) ? product.supplier[0] : product.supplier;
    if (product.imageStatus !== "verified" || product.priceStatus !== "verified" ||
        product.categoryStatus !== "verified" || !product.images?.length) continue;
    if (product.source !== "marcha_direct" && supplier?.status !== "approved") continue;
    counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
    const parentId = categoriesById.get(product.categoryId)?.parentId;
    if (parentId) counts.set(parentId, (counts.get(parentId) ?? 0) + 1);
  }
  response.json({
    categories: ((categories ?? []) as CategoryRow[]).filter((category) => !category.parentId).map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      imageUrl: category.imageUrl,
      parentId: category.parentId,
      productCount: counts.get(category.id) ?? 0,
    })),
  });
});

router.get("/products", async (request, response) => {
  const query = paginationSchema.parse(request.query);
  const promotions = await loadPromotions(true);
  const { data: approvedSuppliers, error: supplierError } = await supabase
    .from("Supplier").select("id").eq("status", "approved");
  if (supplierError) throw new Error(`Could not load approved suppliers: ${supplierError.message}`);
  const supplierIds = (approvedSuppliers ?? []).map((supplier) => supplier.id as string);
  let requestQuery = supabase.from("Product")
    .select("*, category:Category(id,name,slug,parentId,isVisible), supplier:Supplier(id,name,status), inventory:Inventory(id,quantity,reservedQty,lowStockAt), images:ProductImage(id,url,altText,sortOrder)")
    .eq("status", "published")
    .eq("imageStatus", "verified")
    .eq("priceStatus", "verified")
    .eq("categoryStatus", "verified");

  if (supplierIds.length) {
    requestQuery = requestQuery.or(`source.eq.marcha_direct,supplierId.in.(${supplierIds.join(",")})`);
  } else {
    requestQuery = requestQuery.eq("source", "marcha_direct");
  }
  const { data, error } = await requestQuery;
  if (error) throw new Error(`Could not load products: ${error.message}`);

  const eligibleProducts = ((data ?? []) as ProductRow[]).filter((product) =>
    product.images?.length &&
    product.category?.isVisible &&
    (product.source === "marcha_direct" || product.supplier?.status === "approved"),
  );
  const verifiedStockIds = await loadVerifiedStockIds(
    eligibleProducts.map((product) => product.inventory?.id).filter((id): id is string => Boolean(id)),
  );
  let products = eligibleProducts.map((product) => ({
    product,
    mapped: mapProduct(product, promotions, Boolean(product.inventory?.id && verifiedStockIds.has(product.inventory.id))),
  }));
  if (query.categoryId) products = products.filter(({ product }) => product.categoryId === query.categoryId);
  if (query.categorySlug) {
    const { data: selectedCategory, error: categoryError } = await supabase.from("Category")
      .select("id").eq("slug", query.categorySlug).maybeSingle();
    if (categoryError) throw new Error(`Could not load selected category: ${categoryError.message}`);
    if (!selectedCategory) {
      products = [];
    } else {
      const { data: children, error: childrenError } = await supabase.from("Category")
        .select("id").eq("parentId", selectedCategory.id).eq("isVisible", true);
      if (childrenError) throw new Error(`Could not load subcategories: ${childrenError.message}`);
      const categoryIds = new Set([selectedCategory.id, ...(children ?? []).map((category) => category.id as string)]);
      products = products.filter(({ product }) => categoryIds.has(product.categoryId));
    }
  }
  if (query.search) {
    const search = query.search.toLocaleLowerCase();
    products = products.filter(({ product }) =>
      [product.name, product.description, product.origin, product.category?.name, product.sku]
        .some((value) => value?.toLocaleLowerCase().includes(search)),
    );
  }
  if (query.promotionsOnly === "true") {
    products = products.filter(({ mapped }) => mapped.promotion !== null);
  }
  if (query.minPrice !== undefined) products = products.filter(({ mapped }) => mapped.priceTnd >= query.minPrice!);
  if (query.maxPrice !== undefined) products = products.filter(({ mapped }) => mapped.priceTnd <= query.maxPrice!);
  products.sort((left, right) => {
    if (query.sort === "featured" && left.product.isFeatured !== right.product.isFeatured) {
      return Number(right.product.isFeatured) - Number(left.product.isFeatured);
    }
    return query.sort === "name"
      ? left.product.name.localeCompare(right.product.name)
      : query.sort === "price"
        ? left.mapped.priceTnd - right.mapped.priceTnd
        : right.product.createdAt.localeCompare(left.product.createdAt);
  });

  const total = products.length;
  const start = (query.page - 1) * query.pageSize;
  response.json({
    products: products.slice(start, start + query.pageSize).map(({ mapped }) => mapped),
    pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) },
  });
});

router.get("/products/:idOrSlug", async (request, response) => {
  const idOrSlug = z.string().min(1).max(160).parse(request.params.idOrSlug);
  const [{ data, error }, promotions] = await Promise.all([
    supabase.from("Product")
      .select("*, category:Category(id,name,slug,parentId,isVisible), supplier:Supplier(id,name,status), inventory:Inventory(id,quantity,reservedQty,lowStockAt), images:ProductImage(id,url,altText,sortOrder)")
      .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .eq("status", "published")
      .eq("imageStatus", "verified")
      .eq("priceStatus", "verified")
      .eq("categoryStatus", "verified")
      .limit(1)
      .maybeSingle(),
    loadPromotions(true),
  ]);
  if (error) throw new Error(`Could not load product: ${error.message}`);
  const product = data as ProductRow | null;
  if (!product || !product.category?.isVisible || !product.images?.length ||
      (product.source === "marketplace" && product.supplier?.status !== "approved")) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", "This published product is not available.");
  }
  const verifiedStockIds = await loadVerifiedStockIds(product.inventory?.id ? [product.inventory.id] : []);
  response.json({
    product: mapProduct(product, promotions, Boolean(product.inventory?.id && verifiedStockIds.has(product.inventory.id))),
  });
});

router.get("/delivery-zones", async (_request, response) => {
  const { data, error } = await supabase.from("DeliveryZone")
    .select("id,name,city,feeTnd,isActive,postalCodes")
    .eq("isActive", true)
    .order("city")
    .order("name");
  if (error) throw new Error(`Could not load delivery zones: ${error.message}`);
  response.json({
    zones: (data ?? []).map((zone) => ({ ...zone, feeTnd: Number(zone.feeTnd) })),
  });
});

export default router;
