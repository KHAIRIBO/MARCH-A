import { Router } from "express";
import { z } from "zod";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { loadPromotions, priceWithPromotion, type PromotionRecord } from "../promotion-pricing.js";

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
  origin: string;
  source: "marcha_direct" | "marketplace";
  supplierId: string | null;
  status: string;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  category: { id: string; name: string; slug: string; parentId: string | null } | null;
  supplier: { id: string; name: string; status: string } | null;
  inventory: { quantity: number; reservedQty: number } | null;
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

export function mapProduct(product: ProductRow, promotions: PromotionRecord[] = []) {
  const quantity = Number(product.inventory?.quantity ?? 0);
  const reserved = Number(product.inventory?.reservedQty ?? 0);
  const availableQuantity = Math.max(0, quantity - reserved);
  const pricing = priceWithPromotion({
    ...product,
    parentCategoryId: product.category?.parentId,
  }, promotions);
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    category: product.category,
    priceTnd: pricing.priceTnd,
    regularPriceTnd: pricing.regularPriceTnd,
    discountTnd: pricing.discountTnd,
    promotion: pricing.promotion,
    unit: product.unit,
    minOrderQty: Number(product.minOrderQty),
    origin: product.origin,
    source: product.source,
    supplier: product.supplier,
    status: product.status,
    isFeatured: product.isFeatured,
    availableQuantity,
    availability: availableQuantity > 0 ? "in_stock" : "out_of_stock",
    images: product.images ?? [],
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

router.get("/categories", async (_request, response) => {
  const [{ data: categories, error }, { data: products, error: productError }] = await Promise.all([
    supabase.from("Category").select("*").eq("isVisible", true).order("sortOrder").order("name"),
    supabase.from("Product")
      .select("categoryId,source,supplier:Supplier(status)")
      .eq("status", "published"),
  ]);
  if (error) throw new Error(`Could not load categories: ${error.message}`);
  if (productError) throw new Error(`Could not count published products: ${productError.message}`);
  const counts = new Map<string, number>();
  const categoriesById = new Map(((categories ?? []) as CategoryRow[]).map((category) => [category.id, category]));
  for (const product of products ?? []) {
    const supplier = Array.isArray(product.supplier) ? product.supplier[0] : product.supplier;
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
    .select("*, category:Category(id,name,slug,parentId), supplier:Supplier(id,name,status), inventory:Inventory(quantity,reservedQty), images:ProductImage(id,url,altText,sortOrder)")
    .eq("status", "published");

  if (supplierIds.length) {
    requestQuery = requestQuery.or(`source.eq.marcha_direct,supplierId.in.(${supplierIds.join(",")})`);
  } else {
    requestQuery = requestQuery.eq("source", "marcha_direct");
  }
  const { data, error } = await requestQuery;
  if (error) throw new Error(`Could not load products: ${error.message}`);

  let products = ((data ?? []) as ProductRow[]).filter((product) =>
    product.source === "marcha_direct" || product.supplier?.status === "approved",
  ).map((product) => ({ product, mapped: mapProduct(product, promotions) }));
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
      [product.name, product.description, product.origin, product.category?.name]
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
      .select("*, category:Category(id,name,slug,parentId), supplier:Supplier(id,name,status), inventory:Inventory(quantity,reservedQty), images:ProductImage(id,url,altText,sortOrder)")
      .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .eq("status", "published")
      .limit(1)
      .maybeSingle(),
    loadPromotions(true),
  ]);
  if (error) throw new Error(`Could not load product: ${error.message}`);
  const product = data as ProductRow | null;
  if (!product || (product.source === "marketplace" && product.supplier?.status !== "approved")) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", "This published product is not available.");
  }
  response.json({ product: mapProduct(product, promotions) });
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
