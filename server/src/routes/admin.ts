import { createHash, randomUUID } from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import { logActivity } from "../activity.js";
import { config } from "../config.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireAdmin, requireUser } from "../middleware/auth.js";
import { getPromotionStatus, loadPromotions } from "../promotion-pricing.js";
import { parseCsvRecords } from "../csv.js";
import { isProductReadyForPublication } from "../product-readiness.js";
import { fetchCarrefourPrices } from "../catalog-verification.js";
import { decryptRechargeCode, encryptRechargeCode, generateRechargeCode, hashRechargeCode, normalizeRechargeCode } from "../wallet.js";
import { notify, notifyAdmins } from "../notifications.js";
import { matchPaymentError, periodRange, tunisDate, type FinancePeriod } from "../payments-core.js";
import { paymentRequestReceipt } from "../receipts.js";
import { parseDailyLimitTnd } from "../transfers-core.js";

const router = Router();
const imageBucket = "marcheo-assets";

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  description: string;
  categoryId: string;
  priceTnd: number;
  purchasePriceTnd: number | null;
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  origin: string;
  source: "marcha_direct" | "marketplace";
  supplierId: string | null;
  status: string;
  imageStatus: "missing" | "unverified" | "verified" | "needs_review";
  priceStatus: "unverified" | "verified" | "needs_review";
  categoryStatus: "unverified" | "verified" | "needs_review";
  priceSourceName: string | null;
  priceSourceUrl: string | null;
  pricePackageSize: string | null;
  priceVerifiedAt: string | null;
  imageSourceName: string | null;
  imageSourceUrl: string | null;
  imageUsageRights: string | null;
  imageVerifiedAt: string | null;
  lastVerifiedAt: string | null;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  category?: { id: string; name: string; slug: string; isVisible?: boolean } | null;
  supplier?: { id: string; name: string; status: string } | null;
  inventory?: { id: string; quantity: number; reservedQty: number; lowStockAt: number } | null;
  images?: { id: string; url: string; altText: string | null; sortOrder: number }[];
};

const productSelect = "*, category:Category(id,name,slug,isVisible), supplier:Supplier(id,name,status), inventory:Inventory(id,quantity,reservedQty,lowStockAt), images:ProductImage(id,url,altText,sortOrder)";
const imageUrlSchema = z.union([
  z.string().regex(/^\/uploads\/products\/[a-f0-9-]+\.webp$/i),
  z.string().url().max(2048),
]);
function isStoredProductImage(imageUrl: string): boolean {
  try {
    const url = new URL(imageUrl);
    return url.origin === new URL(config.SUPABASE_URL).origin &&
      url.pathname.startsWith(`/storage/v1/object/public/${imageBucket}/`);
  } catch {
    return false;
  }
}
const productCsvHeaders = ["product_name", "category", "price_tnd", "unit", "stock_quantity"];
const productCsvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
}).single("file");
const productImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new HttpError(400, "INVALID_IMAGE_TYPE", "Images must be JPG, PNG, or WebP."));
      return;
    }
    callback(null, true);
  },
}).single("image");

const productInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  sku: z.string().trim().max(100).nullable().optional().transform((value) => value || null),
  description: z.string().trim().min(5).max(10000),
  categoryId: z.string().min(1),
  priceTnd: z.coerce.number().finite().min(0.001).max(10000000),
  purchasePriceTnd: z.coerce.number().finite().min(0).max(10000000).nullable().optional().transform((value) => value ?? null),
  unit: z.enum(["kg", "g", "piece", "litre", "pack"]),
  quantity: z.coerce.number().finite().min(0).max(100000000),
  minOrderQty: z.coerce.number().finite().positive().max(100000000),
  lowStockAt: z.coerce.number().finite().min(0).max(100000000).default(5),
  origin: z.string().trim().min(2).max(120),
  source: z.enum(["marcha_direct", "marketplace"]),
  supplierId: z.string().nullable().optional(),
  status: z.enum(["draft", "pending", "published", "archived"]),
  imageStatus: z.enum(["missing", "unverified", "verified", "needs_review"]).default("missing"),
  priceStatus: z.enum(["unverified", "verified", "needs_review"]).default("unverified"),
  categoryStatus: z.enum(["unverified", "verified", "needs_review"]).default("unverified"),
  priceSourceName: z.string().trim().min(2).max(160).nullable().optional(),
  priceSourceUrl: z.string().url().max(2048).nullable().optional(),
  pricePackageSize: z.string().trim().min(1).max(160).nullable().optional(),
  imageSourceName: z.string().trim().min(2).max(160).nullable().optional(),
  imageSourceUrl: z.string().url().max(2048).nullable().optional(),
  imageUsageRights: z.string().trim().min(3).max(500).nullable().optional(),
  isFeatured: z.boolean().optional(),
  imageUrls: z.array(imageUrlSchema).max(8),
}).superRefine((product, context) => {
  if (product.source === "marketplace" && !product.supplierId) {
    context.addIssue({ code: "custom", path: ["supplierId"], message: "Marketplace products require an approved supplier." });
  }
  if (product.imageUrls.length === 0 && product.imageStatus !== "missing") {
    context.addIssue({ code: "custom", path: ["imageStatus"], message: "Products without photos must use the missing-image status." });
  }
  if (product.imageUrls.length > 0 && product.imageStatus === "missing") {
    context.addIssue({ code: "custom", path: ["imageStatus"], message: "Uploaded photos must be marked unverified or verified." });
  }
  if (product.imageStatus === "verified" && (!product.imageSourceName || !product.imageUsageRights)) {
    context.addIssue({ code: "custom", path: ["imageUsageRights"], message: "Verified photos need a source and usage-rights confirmation." });
  }
  if (product.imageStatus === "verified" && product.imageUrls.some((url) => !isStoredProductImage(url))) {
    context.addIssue({ code: "custom", path: ["imageUrls"], message: "Verified photos must be stored in the MARCHA product-image bucket." });
  }
  if (product.priceStatus === "verified" &&
      (!product.priceSourceName || !product.priceSourceUrl || !product.pricePackageSize)) {
    context.addIssue({ code: "custom", path: ["priceSourceUrl"], message: "Verified prices need a source, URL, and matching package size." });
  }
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  imageUrl: z.string().url().max(2048).nullable().optional(),
  isVisible: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(10000).default(0),
  parentId: z.string().nullable().optional(),
});
const categoryUpdateSchema = categorySchema.partial();

const slugify = (value: string) =>
  value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "product";

function pricePackageSize(name: string, unit: string): string {
  const size = name.match(/\b\d+(?:[.,]\d+)?\s?(?:kg|g|l|ml|cl)\b/i)?.[0];
  return size?.replace(/\s+/g, "") ?? unit;
}

function csvProductUnit(value: string): "kg" | "g" | "piece" | "litre" | "pack" {
  const normalized = value.trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (normalized === "kg") return "kg";
  if (normalized === "g") return "g";
  if (normalized === "litre" || normalized === "l") return "litre";
  if (["paquet", "boite", "sachet", "lot", "pack"].includes(normalized)) return "pack";
  if (["unite", "piece", "bouteille", "brique", "pot", "plaquette", "bombonne", "tube",
    "barquette", "flacon", "morceau", "bidon", "bac", "tablette"].includes(normalized)) return "piece";
  throw new HttpError(400, "INVALID_CSV_UNIT", `Unité CSV non prise en charge : ${value}.`);
}

function csvProductKey(name: string, categoryId: string): string {
  return `${categoryId}\u0000${name.trim().normalize("NFKC").toLocaleLowerCase("fr")}`;
}

function throwDatabaseError(error: { message: string } | null, operation: string): void {
  if (error) throw new Error(`${operation}: ${error.message}`);
}

function throwSkuError(error: { code?: string; message?: string } | null, operation: string): void {
  if (!error) return;
  if (error.code === "23505" && error.message?.includes("sku")) {
    throw new HttpError(409, "SKU_IN_USE", "This product reference is already used.");
  }
  throw new Error(`${operation}: ${error.message ?? "unknown database error"}`);
}

async function loadVerifiedStockIds(inventoryIds: string[]): Promise<Set<string>> {
  if (inventoryIds.length === 0) return new Set();
  const { data, error } = await supabase.from("InventoryMovement")
    .select("inventoryId,type")
    .in("inventoryId", inventoryIds)
    .in("type", ["received", "adjustment"]);
  throwDatabaseError(error, "Could not load stock verification history");
  return new Set((data ?? []).map((movement) => movement.inventoryId as string));
}

async function validateCategoryParent(parentId: string | null | undefined, categoryId?: string): Promise<void> {
  if (parentId === undefined || parentId === null) return;
  if (parentId === categoryId) {
    throw new HttpError(400, "INVALID_CATEGORY_PARENT", "A category cannot be its own parent.");
  }
  const { data: parent, error } = await supabase.from("Category")
    .select("id,parentId").eq("id", parentId).maybeSingle();
  throwDatabaseError(error, "Could not validate parent category");
  if (!parent || parent.parentId) {
    throw new HttpError(400, "INVALID_CATEGORY_PARENT", "Choose an existing top-level category as the parent.");
  }
  if (categoryId) {
    const { count, error: childrenError } = await supabase.from("Category")
      .select("id", { count: "exact", head: true }).eq("parentId", categoryId);
    throwDatabaseError(childrenError, "Could not validate category hierarchy");
    if ((count ?? 0) > 0) {
      throw new HttpError(409, "CATEGORY_NESTING_LIMIT", "Categories support one subcategory level.");
    }
  }
}

function mapProduct(product: ProductRow) {
  const quantity = Number(product.inventory?.quantity ?? 0);
  const reserved = Number(product.inventory?.reservedQty ?? 0);
  const images = [...(product.images ?? [])].sort((left, right) => left.sortOrder - right.sortOrder);
  return {
    ...product,
    publicationReady: isProductReadyForPublication({
      hasImage: images.length > 0,
      imageVerified: product.imageStatus === "verified",
      categoryVisible: product.category?.isVisible === true,
      categoryVerified: product.categoryStatus === "verified",
      priceTnd: Number(product.priceTnd),
      priceVerified: product.priceStatus === "verified",
      source: product.source,
      supplierApproved: product.source !== "marketplace" || product.supplier?.status === "approved",
    }),
    priceTnd: Number(product.priceTnd),
    minOrderQty: Number(product.minOrderQty),
    inventory: product.inventory ? {
      ...product.inventory,
      quantity,
      reservedQty: reserved,
      availableQuantity: Math.max(0, quantity - reserved),
      lowStockAt: Number(product.inventory.lowStockAt),
    } : null,
    images,
  };
}

async function validateProductRelations(input: z.infer<typeof productInputSchema>) {
  const { data: category, error: categoryError } = await supabase.from("Category")
    .select("id,isVisible").eq("id", input.categoryId).maybeSingle();
  throwDatabaseError(categoryError, "Could not validate product category");
  if (!category) throw new HttpError(400, "INVALID_CATEGORY", "Select an existing product category.");
  if (input.status === "published" && !category.isVisible) {
    throw new HttpError(409, "CATEGORY_NOT_VISIBLE", "Products in a hidden category cannot be published.");
  }

  if (input.source === "marketplace") {
    const { data: supplier, error: supplierError } = input.supplierId
      ? await supabase.from("Supplier").select("status").eq("id", input.supplierId).maybeSingle()
      : { data: null, error: null };
    throwDatabaseError(supplierError, "Could not validate product supplier");
    if (!supplier || supplier.status !== "approved") {
      throw new HttpError(409, "SUPPLIER_NOT_APPROVED", "Marketplace listings require an approved supplier.");
    }
  }

  if (input.status === "published" && !isProductReadyForPublication({
    hasImage: input.imageUrls.length > 0,
    imageVerified: input.imageStatus === "verified",
    categoryVisible: category.isVisible,
    categoryVerified: input.categoryStatus === "verified",
    priceTnd: input.priceTnd,
    priceVerified: input.priceStatus === "verified",
    source: input.source,
    supplierApproved: input.source !== "marketplace" || Boolean(input.supplierId),
  })) {
    throw new HttpError(
      409,
      "PRODUCT_NOT_READY",
      "Publishing requires a verified photo, verified price, confirmed category, visible category, and approved supplier.",
    );
  }
}

async function validateProductPromotionPrice(productId: string, categoryId: string, priceTnd: number): Promise<void> {
  const promotions = await loadPromotions();
  const hasInvalidDiscount = promotions.some((promotion) =>
    promotion.isActive &&
    getPromotionStatus(promotion) !== "expired" &&
    promotion.discountType === "fixed" &&
    promotion.discountValue >= priceTnd &&
    (promotion.productIds.includes(productId) || promotion.categoryIds.includes(categoryId)),
  );
  if (hasInvalidDiscount) {
    throw new HttpError(409, "PROMOTION_DISCOUNT_TOO_HIGH", "This product price must remain above any active fixed discount that targets it.");
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 8 },
  fileFilter: (_request, file, callback) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.mimetype)) {
      callback(new HttpError(400, "INVALID_IMAGE_TYPE", "Images must be JPG, PNG, or WebP."));
      return;
    }
    callback(null, true);
  },
});

router.use(requireUser, requireAdmin);

router.get("/dashboard", async (_request, response) => {
  const now = new Date();
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const [allProducts, publishedProducts, pendingProducts, totalOrders, paidTotal, paidPayments, recentOrders, inventories] =
    await Promise.all([
      supabase.from("Product").select("id", { count: "exact", head: true }),
      supabase.from("Product").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("Product").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("Order").select("id", { count: "exact", head: true }),
      supabase.from("Payment").select("amountTnd,collectedMethod").eq("status", "paid"),
      supabase.from("Payment").select("amountTnd,collectedMethod,collectedAt,createdAt").eq("status", "paid").gte("createdAt", sevenDaysAgo.toISOString()),
      supabase.from("Order").select("id,orderNumber,status,totalTnd,createdAt,user:User!userId(firstName,lastName,email)")
        .order("createdAt", { ascending: false }).limit(8),
      supabase.from("Inventory").select("quantity,reservedQty,lowStockAt,product:Product!inner(id,name,unit,status)")
        .eq("product.status", "published"),
    ]);
  throwDatabaseError(allProducts.error, "Could not count products");
  throwDatabaseError(publishedProducts.error, "Could not count published products");
  throwDatabaseError(pendingProducts.error, "Could not count pending products");
  throwDatabaseError(totalOrders.error, "Could not count orders");
  throwDatabaseError(paidTotal.error, "Could not load paid payments");
  throwDatabaseError(paidPayments.error, "Could not load recent paid payments");
  throwDatabaseError(recentOrders.error, "Could not load recent orders");
  throwDatabaseError(inventories.error, "Could not load inventory");

  // Real money only: orders paid with MARCHA credit are virtual money and are counted apart.
  const isCredit = (payment: { collectedMethod?: string | null }) => payment.collectedMethod === "wallet";
  const paymentTotal = (paidTotal.data ?? []).filter((payment) => !isCredit(payment))
    .reduce((sum, payment) => sum + Number(payment.amountTnd), 0);
  const creditSalesTotal = (paidTotal.data ?? []).filter(isCredit)
    .reduce((sum, payment) => sum + Number(payment.amountTnd), 0);
  const revenueByDay = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(sevenDaysAgo);
    date.setDate(date.getDate() + index);
    const key = tunisDate(date);
    const amountTnd = (paidPayments.data ?? [])
      .filter((payment) => !isCredit(payment) && tunisDate(new Date(payment.collectedAt ?? payment.createdAt)) === key)
      .reduce((sum, payment) => sum + Number(payment.amountTnd), 0);
    return { date: key, amountTnd };
  });
  const inventoryRows = (inventories.data ?? []) as unknown as {
    quantity: number; reservedQty: number; lowStockAt: number;
    product: { id: string; name: string; unit: string } | null;
  }[];
  const lowStock = inventoryRows.filter((item) => item.product &&
    Number(item.quantity) - Number(item.reservedQty) <= Number(item.lowStockAt),
  );
  const recentOrderRows = (recentOrders.data ?? []) as unknown as {
    id: string; orderNumber: string; status: string; totalTnd: number; createdAt: string;
    user: { firstName: string; lastName: string; email: string } | null;
  }[];
  response.json({
    metrics: {
      totalProducts: allProducts.count ?? 0,
      publishedProducts: publishedProducts.count ?? 0,
      pendingProducts: pendingProducts.count ?? 0,
      totalOrders: totalOrders.count ?? 0,
      revenueTnd: Number(paymentTotal.toFixed(3)),
      creditSalesTnd: Number(creditSalesTotal.toFixed(3)),
      lowStockProducts: lowStock.length,
    },
    revenueByDay,
    lowStock: lowStock.slice(0, 8).map((item) => {
      const product = item.product!;
      return {
        productId: product.id,
        name: product.name,
        availableQuantity: Number(item.quantity) - Number(item.reservedQty),
        unit: product.unit,
      };
    }),
    recentOrders: recentOrderRows.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      totalTnd: Number(order.totalTnd),
      customer: `${order.user?.firstName ?? ""} ${order.user?.lastName ?? ""}`.trim(),
      email: order.user?.email ?? "",
      createdAt: order.createdAt,
    })),
  });
});

router.get("/products/completion", async (_request, response) => {
  const [productsResult, inventoriesResult, imagesResult, categoriesResult, movementsResult, suppliersResult] =
    await Promise.all([
      supabase.from("Product").select("id,status,priceTnd,categoryId,source,supplierId,imageStatus,priceStatus,categoryStatus"),
      supabase.from("Inventory").select("id,productId,quantity,reservedQty"),
      supabase.from("ProductImage").select("productId"),
      supabase.from("Category").select("id,isVisible"),
      supabase.from("InventoryMovement").select("inventoryId,type").in("type", ["received", "adjustment"]),
      supabase.from("Supplier").select("id,status"),
    ]);
  throwDatabaseError(productsResult.error, "Could not load catalogue completion products");
  throwDatabaseError(inventoriesResult.error, "Could not load catalogue completion stock");
  throwDatabaseError(imagesResult.error, "Could not load catalogue completion images");
  throwDatabaseError(categoriesResult.error, "Could not load catalogue completion categories");
  throwDatabaseError(movementsResult.error, "Could not load stock verification history");
  throwDatabaseError(suppliersResult.error, "Could not load catalogue completion suppliers");

  const products = productsResult.data ?? [];
  const inventoryByProduct = new Map((inventoriesResult.data ?? []).map((item) => [item.productId, item]));
  const productsWithImages = new Set((imagesResult.data ?? []).map((image) => image.productId));
  const categoryIds = new Set((categoriesResult.data ?? []).filter((category) => category.isVisible).map((category) => category.id));
  const verifiedInventoryIds = new Set((movementsResult.data ?? []).map((movement) => movement.inventoryId));
  const approvedSupplierIds = new Set(
    (suppliersResult.data ?? []).filter((supplier) => supplier.status === "approved").map((supplier) => supplier.id),
  );
  const productsWithoutImages = products.filter((product) =>
    !productsWithImages.has(product.id) || product.imageStatus !== "verified",
  ).length;
  const productsWithUnverifiedPrices = products.filter((product) => product.priceStatus !== "verified").length;
  const productsWithUnverifiedCategories = products.filter((product) =>
    !categoryIds.has(product.categoryId) || product.categoryStatus !== "verified",
  ).length;
  const productsWithoutVerifiedStock = products.filter((product) => {
    const inventoryItem = inventoryByProduct.get(product.id);
    return !inventoryItem || !verifiedInventoryIds.has(inventoryItem.id);
  }).length;
  const productsReadyToPublish = products.filter((product) => {
    return product.status !== "archived" && isProductReadyForPublication({
      hasImage: productsWithImages.has(product.id),
      imageVerified: product.imageStatus === "verified",
      categoryVisible: categoryIds.has(product.categoryId),
      categoryVerified: product.categoryStatus === "verified",
      priceTnd: Number(product.priceTnd),
      priceVerified: product.priceStatus === "verified",
      source: product.source === "marketplace" ? "marketplace" : "marcha_direct",
      supplierApproved: approvedSupplierIds.has(product.supplierId),
    });
  }).length;
  const productsUnavailableForPurchase = products.filter((product) => {
    const inventoryItem = inventoryByProduct.get(product.id);
    return !inventoryItem || Number(inventoryItem.quantity) - Number(inventoryItem.reservedQty) <= 0;
  }).length;
  response.json({
    totalProducts: products.length,
    publishedProducts: products.filter((product) => product.status === "published").length,
    draftProducts: products.filter((product) => product.status === "draft").length,
    pendingProducts: products.filter((product) => product.status === "pending").length,
    archivedProducts: products.filter((product) => product.status === "archived").length,
    productsWithoutImages,
    productsWithUnverifiedPrices,
    productsWithUnverifiedCategories,
    productsWithoutVerifiedStock,
    productsReadyToPublish,
    productsWithZeroStock: products.filter((product) => {
      const inventoryItem = inventoryByProduct.get(product.id);
      return !inventoryItem || Number(inventoryItem.quantity) - Number(inventoryItem.reservedQty) <= 0;
    }).length,
    productsUnavailableForPurchase,
  });
});

router.get("/products", async (request, response) => {
  const query = z.object({
    search: z.string().trim().max(120).optional(),
    categoryId: z.string().optional(),
    status: z.enum(["draft", "pending", "published", "archived"]).optional(),
    verification: z.enum(["verified", "needs_review"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(500).default(50),
    sortBy: z.enum(["name", "price", "createdAt", "updatedAt"]).default("updatedAt"),
    sortDirection: z.enum(["asc", "desc"]).default("desc"),
  }).parse(request.query);
  let productQuery =   supabase.from("Product").select(productSelect)
    .order(query.sortBy === "price" ? "priceTnd" : query.sortBy, { ascending: query.sortDirection === "asc" }).order("id", { ascending: false });
  if (query.categoryId) productQuery = productQuery.eq("categoryId", query.categoryId);
  if (query.status) productQuery = productQuery.eq("status", query.status);
  if (query.verification === "verified") {
    productQuery = productQuery
      .eq("imageStatus", "verified")
      .eq("priceStatus", "verified")
      .eq("categoryStatus", "verified");
  } else if (query.verification === "needs_review") {
    productQuery = productQuery.or("imageStatus.neq.verified,priceStatus.neq.verified,categoryStatus.neq.verified");
  }
  const { data, error } = await productQuery;
  throwDatabaseError(error, "Could not load products");

  let products = (data ?? []) as unknown as ProductRow[];
  if (query.search) {
    const search = query.search.toLocaleLowerCase();
    products = products.filter((product) =>
      product.name.toLocaleLowerCase().includes(search) ||
      product.slug.toLocaleLowerCase().includes(search) ||
      product.sku?.toLocaleLowerCase().includes(search),
    );
  }
  if (query.sortBy === "price") {
    products.sort((left, right) => (Number(left.priceTnd) - Number(right.priceTnd)) * (query.sortDirection === "asc" ? 1 : -1));
  } else if (query.sortBy === "name") {
    products.sort((left, right) => left.name.localeCompare(right.name) * (query.sortDirection === "asc" ? 1 : -1));
  }
  const verifiedInventoryIds = await loadVerifiedStockIds(
    products.map((product) => product.inventory?.id).filter((id): id is string => Boolean(id)),
  );
  const total = products.length;
  const start = (query.page - 1) * query.pageSize;
  response.json({
    products: products.slice(start, start + query.pageSize).map((product) => ({
      ...mapProduct(product),
      stockVerified: Boolean(product.inventory && verifiedInventoryIds.has(product.inventory.id)),
    })),
    pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) },
  });
});

router.post("/products/import-csv", productCsvUpload, async (request, response) => {
  const file = request.file;
  if (!file) throw new HttpError(400, "CSV_REQUIRED", "Sélectionnez un fichier CSV.");
  if (!file.originalname.toLocaleLowerCase().endsWith(".csv")) {
    throw new HttpError(400, "INVALID_CSV_FILE", "Le fichier doit avoir l’extension .csv.");
  }

  let rows;
  try {
    rows = parseCsvRecords(file.buffer.toString("utf8"), productCsvHeaders, file.originalname);
  } catch (error) {
    throw new HttpError(400, "INVALID_CSV", error instanceof Error ? error.message : "Le fichier CSV est invalide.");
  }
  if (rows.length === 0 || rows.length > 500) {
    throw new HttpError(400, "INVALID_CSV_ROW_COUNT", "Le CSV doit contenir entre 1 et 500 produits.");
  }

  const [{ data: categories, error: categoryError }, { data: existingProducts, error: productsError }] =
    await Promise.all([
      supabase.from("Category").select("id,name,parentId"),
      supabase.from("Product").select("id,name,categoryId,sku"),
    ]);
  throwDatabaseError(categoryError, "Could not load categories for CSV import");
  throwDatabaseError(productsError, "Could not load existing products for CSV import");

  const categoryIds = new Map(
    (categories ?? [])
      .filter((category) => !category.parentId)
      .map((category) => [category.name, category.id]),
  );
  const existingKeys = new Set(
    (existingProducts ?? []).map((product) => csvProductKey(product.name, product.categoryId)),
  );
  const inputKeys = new Set<string>();
  const prepared = rows.map((row, index) => {
    const rowNumber = index + 2;
    const name = row.product_name.trim();
    const categoryName = row.category.trim();
    const categoryId = categoryIds.get(categoryName);
    const priceTnd = Number(row.price_tnd);
    const stockIsMissing = row.stock_quantity.trim() === "";
    const quantity = stockIsMissing ? 0 : Number(row.stock_quantity);
    if (name.length < 2 || name.length > 160) {
      throw new HttpError(400, "INVALID_CSV_PRODUCT_NAME", `Nom invalide à la ligne ${rowNumber}.`);
    }
    if (!categoryId) {
      throw new HttpError(400, "INVALID_CSV_CATEGORY", `Catégorie inconnue à la ligne ${rowNumber} : ${categoryName}.`);
    }
    if (!Number.isFinite(priceTnd) || priceTnd < 0.001 || priceTnd > 10000000) {
      throw new HttpError(400, "INVALID_CSV_PRICE", `Prix TND invalide à la ligne ${rowNumber}.`);
    }
    if (!Number.isFinite(quantity) || quantity < 0 || quantity > 100000000) {
      throw new HttpError(400, "INVALID_CSV_STOCK", `Quantité invalide à la ligne ${rowNumber}.`);
    }
    const key = csvProductKey(name, categoryId);
    if (inputKeys.has(key)) {
      throw new HttpError(400, "DUPLICATE_CSV_PRODUCT", `Produit dupliqué à la ligne ${rowNumber} : ${name}.`);
    }
    inputKeys.add(key);
    const stableCode = createHash("sha256").update(key).digest("hex").slice(0, 10);
    return {
      name,
      categoryId,
      priceTnd,
      unit: csvProductUnit(row.unit),
      quantity,
      stockIsMissing,
      key,
      stableCode,
      sku: `CSV-${slugify(categoryName).slice(0, 20)}-${slugify(name).slice(0, 55)}-${stableCode}`,
      rowNumber,
    };
  });

  let created = 0;
  let skippedExisting = 0;
  const rowsWithoutStock = prepared.filter((product) => product.stockIsMissing).length;
  for (const product of prepared) {
    if (existingKeys.has(product.key)) {
      skippedExisting += 1;
      continue;
    }

    const id = randomUUID();
    const inventoryId = randomUUID();
    const now = new Date().toISOString();
    const description = product.stockIsMissing
      ? "Import CSV. Stock physique MARCHA non renseigné; quantité vendable fixée à 0, sans prétendre à un comptage. Origine et image produit à confirmer avant publication."
      : "Import CSV. Quantité de stock à vérifier avant publication. Origine et image produit à confirmer.";
    const { error: insertProductError } = await supabase.from("Product").insert({
      id,
      name: product.name,
      sku: product.sku,
      slug: `${slugify(product.name).slice(0, 80)}-${product.stableCode}`,
      description,
      categoryId: product.categoryId,
      priceTnd: product.priceTnd,
      unit: product.unit,
      minOrderQty: 1,
      origin: "À vérifier",
      source: "marcha_direct",
      supplierId: null,
      status: "draft",
      isFeatured: false,
      createdAt: now,
      updatedAt: now,
    });
    if (insertProductError) {
      throw new Error(`Could not import CSV row ${product.rowNumber}: ${insertProductError.message}`);
    }

    const { error: inventoryError } = await supabase.from("Inventory").insert({
      id: inventoryId,
      productId: id,
      quantity: product.quantity,
      reservedQty: 0,
      lowStockAt: 5,
      createdAt: now,
      updatedAt: now,
    });
    if (inventoryError) {
      const { error: rollbackError } = await supabase.from("Product").delete().eq("id", id);
      if (rollbackError) {
        throw new Error(`Inventory insert failed at CSV row ${product.rowNumber}, and rollback failed: ${rollbackError.message}`);
      }
      throw new Error(`Could not create inventory at CSV row ${product.rowNumber}: ${inventoryError.message}`);
    }

    existingKeys.add(product.key);
    created += 1;
  }

  response.status(created ? 201 : 200).json({
    created,
    skippedExisting,
    rowsWithoutStock,
    savedAsDrafts: created,
    imagesRequiredBeforePublishing: created,
  });
});

router.post("/products", async (request, response) => {
  const input = productInputSchema.parse(request.body);
  await validateProductRelations(input);
  const id = randomUUID();
  const now = new Date().toISOString();
  await validateProductPromotionPrice(id, input.categoryId, input.priceTnd);
  const { data: created, error: productError } = await supabase.from("Product").insert({
    id,
    name: input.name,
    sku: input.sku,
    slug: `${slugify(input.name)}-${randomUUID().slice(0, 8)}`,
    description: input.description,
    categoryId: input.categoryId,
    priceTnd: input.priceTnd,
    purchasePriceTnd: input.purchasePriceTnd,
    unit: input.unit,
    minOrderQty: input.minOrderQty,
    origin: input.origin,
    source: input.source,
    supplierId: input.supplierId || null,
    status: input.status,
    imageStatus: input.imageUrls.length ? input.imageStatus : "missing",
    priceStatus: input.priceStatus,
    categoryStatus: input.categoryStatus,
    priceSourceName: input.priceSourceName ?? null,
    priceSourceUrl: input.priceSourceUrl ?? null,
    pricePackageSize: input.pricePackageSize ?? null,
    priceVerifiedAt: input.priceStatus === "verified" ? now : null,
    imageSourceName: input.imageSourceName ?? null,
    imageSourceUrl: input.imageSourceUrl ?? null,
    imageUsageRights: input.imageUsageRights ?? null,
    imageVerifiedAt: input.imageStatus === "verified" ? now : null,
    lastVerifiedAt: input.priceStatus === "verified" || input.imageStatus === "verified" ||
      input.categoryStatus === "verified" ? now : null,
    isFeatured: input.isFeatured ?? false,
    createdAt: now,
    updatedAt: now,
  }).select(productSelect).single();
  throwSkuError(productError, "Could not create product");
  if (!created) throw new Error("Could not create product: no product was returned.");

  if (input.imageUrls.length) {
    const { error } = await supabase.from("ProductImage").insert(input.imageUrls.map((url, sortOrder) => ({
      id: randomUUID(), productId: id, url, altText: input.name, sortOrder, createdAt: now, updatedAt: now,
    })));
    throwDatabaseError(error, "Could not create product images");
  }
  const inventoryId = randomUUID();
  const { error: inventoryError } = await supabase.from("Inventory").insert({
    id: inventoryId,
    productId: id,
    quantity: input.quantity,
    reservedQty: 0,
    lowStockAt: input.lowStockAt,
    createdAt: now,
    updatedAt: now,
  });
  throwDatabaseError(inventoryError, "Could not create product inventory");
  if (input.quantity > 0) {
    const { error } = await supabase.from("InventoryMovement").insert({
      id: randomUUID(), inventoryId, type: "received", quantityDelta: input.quantity,
      reservedDelta: 0, note: "Initial stock",
    });
    throwDatabaseError(error, "Could not record initial inventory movement");
  }
  const { data: completeProduct, error: completeProductError } = await supabase.from("Product")
    .select(productSelect).eq("id", id).single();
  throwDatabaseError(completeProductError, "Could not load created product");
  response.status(201).json({ product: mapProduct(completeProduct as unknown as ProductRow) });
});

router.patch("/products/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const input = productInputSchema.parse(request.body);
  const { data: current, error: currentError } = await supabase.from("Product").select("*").eq("id", id).maybeSingle();
  throwDatabaseError(currentError, "Could not load product");
  if (!current) throw new HttpError(404, "PRODUCT_NOT_FOUND", "This product does not exist.");
  const { data: currentImages, error: currentImagesError } = await supabase.from("ProductImage")
    .select("url").eq("productId", id);
  throwDatabaseError(currentImagesError, "Could not load current product images");
  const imagesChanged = JSON.stringify((currentImages ?? []).map((image) => image.url)) !== JSON.stringify(input.imageUrls);
  const categoryChanged = current.categoryId !== input.categoryId;
  const priceChanged = Number(current.priceTnd) !== input.priceTnd;
  const verifiedInput = {
    ...input,
    imageStatus: imagesChanged ? input.imageUrls.length ? "unverified" as const : "missing" as const : input.imageStatus,
    priceStatus: priceChanged ? "needs_review" as const : input.priceStatus,
    categoryStatus: categoryChanged ? "needs_review" as const : input.categoryStatus,
  };
  await validateProductRelations(verifiedInput);
  await validateProductPromotionPrice(id, input.categoryId, input.priceTnd);

  const { data: inventory, error: inventoryError } = await supabase.from("Inventory")
    .select("*").eq("productId", id).maybeSingle();
  throwDatabaseError(inventoryError, "Could not load product inventory");
  if (!inventory) throw new Error("Could not update product: inventory is missing.");
  if (input.quantity < Number(inventory.reservedQty)) {
    throw new HttpError(409, "STOCK_RESERVED", "Available stock cannot be reduced below quantities reserved for orders.");
  }
  const quantityDelta = input.quantity - Number(inventory.quantity);
  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase.from("Product").update({
    name: input.name,
    sku: input.sku,
    ...(current.name !== input.name ? { slug: `${slugify(input.name)}-${randomUUID().slice(0, 8)}` } : {}),
    description: input.description,
    categoryId: input.categoryId,
    priceTnd: input.priceTnd,
    purchasePriceTnd: input.purchasePriceTnd,
    unit: input.unit,
    minOrderQty: input.minOrderQty,
    origin: input.origin,
    source: input.source,
    supplierId: input.supplierId || null,
    status: input.status,
    imageStatus: verifiedInput.imageUrls.length ? verifiedInput.imageStatus : "missing",
    priceStatus: verifiedInput.priceStatus,
    categoryStatus: verifiedInput.categoryStatus,
    priceSourceName: verifiedInput.priceSourceName ?? null,
    priceSourceUrl: verifiedInput.priceSourceUrl ?? null,
    pricePackageSize: verifiedInput.pricePackageSize ?? null,
    priceVerifiedAt: verifiedInput.priceStatus === "verified" ? now : null,
    imageSourceName: verifiedInput.imageSourceName ?? null,
    imageSourceUrl: verifiedInput.imageSourceUrl ?? null,
    imageUsageRights: verifiedInput.imageUsageRights ?? null,
    imageVerifiedAt: verifiedInput.imageStatus === "verified" ? now : null,
    lastVerifiedAt: verifiedInput.priceStatus === "verified" || verifiedInput.imageStatus === "verified" ||
      verifiedInput.categoryStatus === "verified" ? now : current.lastVerifiedAt,
    ...(input.isFeatured === undefined ? {} : { isFeatured: input.isFeatured }),
    updatedAt: now,
  }).eq("id", id).select(productSelect).single();
  throwSkuError(updateError, "Could not update product");
  if (!updated) throw new Error("Could not update product: no product was returned.");

  const { error: deleteImagesError } = await supabase.from("ProductImage").delete().eq("productId", id);
  throwDatabaseError(deleteImagesError, "Could not replace product images");
  if (input.imageUrls.length) {
    const { error } = await supabase.from("ProductImage").insert(input.imageUrls.map((url, sortOrder) => ({
      id: randomUUID(), productId: id, url, altText: input.name, sortOrder, createdAt: now, updatedAt: now,
    })));
    throwDatabaseError(error, "Could not replace product images");
  }
  const { error: updateInventoryError } = await supabase.from("Inventory").update({
    quantity: input.quantity, lowStockAt: input.lowStockAt, updatedAt: now,
  }).eq("id", inventory.id);
  throwDatabaseError(updateInventoryError, "Could not update product inventory");
  if (quantityDelta !== 0 || input.status === "published") {
    const { error } = await supabase.from("InventoryMovement").insert({
      id: randomUUID(), inventoryId: inventory.id, type: "adjustment", quantityDelta,
      reservedDelta: 0,
      note: quantityDelta === 0 ? "Stock verified during product publication." : "Product form stock update",
    });
    throwDatabaseError(error, "Could not record inventory movement");
  }
  const { data: completeProduct, error: completeProductError } = await supabase.from("Product")
    .select(productSelect).eq("id", id).single();
  throwDatabaseError(completeProductError, "Could not load updated product");
  response.json({ product: mapProduct(completeProduct as unknown as ProductRow) });
});

router.delete("/products/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { count, error: historyError } = await supabase.from("OrderItem")
    .select("id", { count: "exact", head: true }).eq("productId", id);
  throwDatabaseError(historyError, "Could not check product order history");
  if ((count ?? 0) > 0) {
    throw new HttpError(409, "PRODUCT_HAS_ORDER_HISTORY", "Products in order history cannot be deleted. Archive this product instead.");
  }
  const { data: inventoryRow, error: inventoryLookupError } = await supabase.from("Inventory")
    .select("id").eq("productId", id).maybeSingle();
  throwDatabaseError(inventoryLookupError, "Could not check product inventory history");
  if (inventoryRow) {
    const { count: movementCount, error: movementError } = await supabase.from("InventoryMovement")
      .select("id", { count: "exact", head: true }).eq("inventoryId", inventoryRow.id);
    throwDatabaseError(movementError, "Could not check product inventory history");
    if ((movementCount ?? 0) > 0) {
      throw new HttpError(409, "PRODUCT_HAS_INVENTORY_HISTORY", "Products with recorded stock movements cannot be deleted. Archive this product instead.");
    }
  }
  const { data: product, error: productError } = await supabase.from("Product")
    .select("id").eq("id", id).maybeSingle();
  throwDatabaseError(productError, "Could not load product");
  if (!product) throw new HttpError(404, "PRODUCT_NOT_FOUND", "This product does not exist.");
  const { error } = await supabase.from("Product").delete().eq("id", id);
  throwDatabaseError(error, "Could not delete product");
  response.status(204).end();
});

router.post("/products/images/by-sku", productImageUpload, async (request, response) => {
  const file = request.file;
  if (!file) throw new HttpError(400, "PRODUCT_IMAGE_REQUIRED", "Sélectionnez une image produit.");
  if (z.enum(["true"]).safeParse(request.body.rightsConfirmed).success !== true) {
    throw new HttpError(400, "IMAGE_RIGHTS_REQUIRED", "Confirmez l’autorisation d’utilisation de chaque photo.");
  }
  const sku = path.parse(path.basename(file.originalname)).name.trim();
  if (!sku) throw new HttpError(400, "IMAGE_SKU_REQUIRED", "Nommez chaque image avec le SKU ou code-barres du produit.");

  const { data: product, error: productError } = await supabase.from("Product")
    .select("id,name,sku,imageStatus").eq("sku", sku).maybeSingle();
  throwDatabaseError(productError, "Could not find product for image SKU");
  if (!product) throw new HttpError(404, "PRODUCT_SKU_NOT_FOUND", `Aucun produit ne correspond au SKU ${sku}.`);

  const { data: existingImages, error: imagesError } = await supabase.from("ProductImage")
    .select("id,sortOrder").eq("productId", product.id).order("sortOrder", { ascending: true });
  throwDatabaseError(imagesError, "Could not load product images");
  if ((existingImages ?? []).length >= 8) {
    throw new HttpError(409, "PRODUCT_IMAGE_LIMIT", "Ce produit possède déjà le maximum de 8 images.");
  }

  let converted: Buffer;
  try {
    const image = sharp(file.buffer, { limitInputPixels: 40000000, failOn: "error" });
    const metadata = await image.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
      throw new HttpError(400, "INVALID_IMAGE_CONTENT", "Le fichier ne contient pas une image JPG, PNG ou WebP valide.");
    }
    converted = await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 }).toBuffer();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "INVALID_IMAGE_CONTENT", "L’image n’a pas pu être décodée.");
  }

  const storage = supabase.storage.from(imageBucket);
  const objectPath = `products/${product.id}/${randomUUID()}.webp`;
  const { error: uploadError } = await storage.upload(objectPath, converted, {
    cacheControl: "31536000",
    contentType: "image/webp",
    upsert: false,
  });
  throwDatabaseError(uploadError, "Could not upload product image to Supabase Storage");
  const publicUrl = storage.getPublicUrl(objectPath).data.publicUrl;
  let imageResponse: Response;
  try {
    imageResponse = await fetch(publicUrl, { method: "HEAD", signal: AbortSignal.timeout(15000) });
  } catch {
    const { error: cleanupError } = await storage.remove([objectPath]);
    if (cleanupError) console.error("Could not remove unreachable product image:", cleanupError.message);
    throw new HttpError(502, "PRODUCT_IMAGE_UNAVAILABLE", "Le stockage public n’a pas confirmé le chargement de l’image.");
  }
  if (!imageResponse.ok) {
    const { error: cleanupError } = await storage.remove([objectPath]);
    if (cleanupError) console.error("Could not remove unverified product image:", cleanupError.message);
    throw new HttpError(502, "PRODUCT_IMAGE_UNAVAILABLE", "L’image envoyée ne peut pas être vérifiée dans le stockage public.");
  }

  const now = new Date().toISOString();
  const { error: insertError } = await supabase.from("ProductImage").insert({
    id: randomUUID(),
    productId: product.id,
    url: publicUrl,
    altText: product.name,
    sortOrder: existingImages?.length ?? 0,
    createdAt: now,
    updatedAt: now,
  });
  if (insertError) {
    const { error: cleanupError } = await storage.remove([objectPath]);
    if (cleanupError) console.error("Could not remove image after database insert failure:", cleanupError.message);
    throwDatabaseError(insertError, "Could not link product image");
  }
  if (product.imageStatus !== "verified") {
    const { error: verificationError } = await supabase.from("Product").update({
      imageStatus: "unverified",
      imageSourceName: "Photo autorisée par MARCHA",
      imageUsageRights: "Droits confirmés par l’administrateur lors de l’import; correspondance visuelle à valider.",
      imageVerifiedAt: null,
      updatedAt: now,
    }).eq("id", product.id);
    if (verificationError) {
      const { error: deleteError } = await supabase.from("ProductImage").delete()
        .eq("productId", product.id).eq("url", publicUrl);
      const { error: cleanupError } = await storage.remove([objectPath]);
      console.error(JSON.stringify({
        event: "catalogue.image_metadata_update_failed",
        productId: product.id,
        metadataError: verificationError.message,
        unlinkError: deleteError?.message,
        storageCleanupError: cleanupError?.message,
      }));
      throwDatabaseError(verificationError, "Could not mark uploaded product image for review");
    }
  }

  response.status(201).json({ image: { productId: product.id, sku, url: publicUrl } });
});

router.post("/products/bulk", async (request, response) => {
  const input = z.object({
    ids: z.array(z.string().min(1)).min(1).max(100).refine((ids) => new Set(ids).size === ids.length),
    status: z.enum(["draft", "pending", "published", "archived"]).optional(),
    categoryId: z.string().min(1).optional(),
    priceTnd: z.coerce.number().finite().min(0.001).max(10000000).optional(),
  }).refine((value) => value.status !== undefined || value.categoryId !== undefined || value.priceTnd !== undefined, {
    message: "Choose a bulk update.",
  }).parse(request.body);
  const { data, error: productError } = await supabase.from("Product")
    .select("id,source,categoryId,priceTnd,supplierId,imageStatus,priceStatus,categoryStatus,images:ProductImage(id),supplier:Supplier(status),category:Category(isVisible)")
    .in("id", input.ids);
  throwDatabaseError(productError, "Could not load selected products");
  const products = (data ?? []) as unknown as {
    id: string;
    source: string;
    categoryId: string;
    priceTnd: number;
    supplierId: string | null;
    imageStatus: string;
    priceStatus: string;
    categoryStatus: string;
    images: { id: string }[] | null;
    supplier: { status: string } | null;
    category: { isVisible: boolean } | null;
  }[];
  if (products.length !== input.ids.length) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", "One or more selected products do not exist.");
  }
  if (input.categoryId) {
    const { data: category, error: categoryError } = await supabase.from("Category")
      .select("id,isVisible").eq("id", input.categoryId).maybeSingle();
    throwDatabaseError(categoryError, "Could not validate bulk product category");
    if (!category) throw new HttpError(400, "INVALID_CATEGORY", "Select an existing product category.");
    if (!category.isVisible) throw new HttpError(409, "CATEGORY_NOT_VISIBLE", "Move products to a visible category.");
  }
  if (input.priceTnd !== undefined || input.categoryId) {
    if (input.status === "published") {
      throw new HttpError(409, "PRODUCT_REVIEW_REQUIRED", "Save price or category changes first, verify them, then publish.");
    }
    for (const product of products) {
      await validateProductPromotionPrice(
        product.id,
        input.categoryId ?? product.categoryId,
        input.priceTnd ?? Number(product.priceTnd),
      );
    }
  }
  if (input.status === "published") {
    if (products.some((product) => !isProductReadyForPublication({
      hasImage: Boolean(product.images?.length),
      imageVerified: product.imageStatus === "verified",
      categoryVisible: input.categoryId ? true : product.category?.isVisible === true,
      categoryVerified: product.categoryStatus === "verified",
      priceTnd: Number(input.priceTnd ?? product.priceTnd),
      priceVerified: product.priceStatus === "verified" && input.priceTnd === undefined,
      source: product.source === "marketplace" ? "marketplace" : "marcha_direct",
      supplierApproved: product.supplier?.status === "approved",
    }))) {
      throw new HttpError(
        409,
        "PRODUCT_NOT_READY",
        "Every selected product needs a verified image, price, category, visible category, and approved supplier when applicable.",
      );
    }
  }
  if (input.priceTnd !== undefined || input.categoryId) {
    const { error: demoteError } = await supabase.from("Product").update({
      status: "draft",
      updatedAt: new Date().toISOString(),
    }).in("id", input.ids).eq("status", "published");
    throwDatabaseError(demoteError, "Could not unpublish products for verification");
  }
  const changes = {
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.categoryId === undefined ? {} : { categoryId: input.categoryId, categoryStatus: "needs_review" }),
    ...(input.priceTnd === undefined ? {} : {
      priceTnd: input.priceTnd,
      priceStatus: "needs_review",
      priceVerifiedAt: null,
    }),
    updatedAt: new Date().toISOString(),
  };
  const { data: updated, error } = await supabase.from("Product").update(changes).in("id", input.ids).select("id");
  throwDatabaseError(error, "Could not update product statuses");
  response.json({ updated: updated?.length ?? 0 });
});

router.post("/products/publish-ready", async (_request, response) => {
  const { data, error } = await supabase.from("Product").select(productSelect);
  throwDatabaseError(error, "Could not load products ready for publication");
  const products = (data ?? []) as unknown as ProductRow[];
  const ready = products.filter((product) =>
    product.status !== "archived" && isProductReadyForPublication({
      hasImage: Boolean(product.images?.length),
      imageVerified: product.imageStatus === "verified",
      categoryVisible: product.category?.isVisible === true,
      categoryVerified: product.categoryStatus === "verified",
      priceTnd: Number(product.priceTnd),
      priceVerified: product.priceStatus === "verified",
      source: product.source,
      supplierApproved: product.source !== "marketplace" || product.supplier?.status === "approved",
    }),
  );
  const toPublish = ready.filter((product) => product.status !== "published");
  for (let offset = 0; offset < toPublish.length; offset += 100) {
    const ids = toPublish.slice(offset, offset + 100).map((product) => product.id);
    const { error: updateError } = await supabase.from("Product").update({
      status: "published",
      updatedAt: new Date().toISOString(),
    }).in("id", ids);
    throwDatabaseError(updateError, "Could not publish ready products");
  }
  response.json({
    published: toPublish.length,
    notReady: products.filter((product) => product.status !== "archived" && !ready.includes(product)).length,
  });
});

router.post("/products/verify-prices", async (request, response) => {
  const input = z.object({
    ids: z.array(z.string().min(1)).min(1).max(100).refine((ids) => new Set(ids).size === ids.length),
  }).parse(request.body);
  const { data, error } = await supabase.from("Product")
    .select("id,name,sku,categoryId,priceTnd,priceStatus,pricePackageSize,priceSourceUrl,status,unit")
    .in("id", input.ids);
  throwDatabaseError(error, "Could not load products for price verification");
  const products = data ?? [];
  if (products.length !== input.ids.length) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", "One or more selected products do not exist.");
  }
  const withSku = products.filter((product) => product.sku);
  const matches = await fetchCarrefourPrices(withSku.map((product) => product.sku as string));
  const now = new Date().toISOString();
  let verified = 0;
  const errors: string[] = [];
  let needsReview = 0;
  for (const product of products) {
    const match = product.sku ? matches.get(product.sku) : undefined;
    const normalizedRemoteName = match?.name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();
    const normalizedProductName = product.name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();
    const nameMatchesSku = Boolean(normalizedRemoteName && normalizedProductName.includes(normalizedRemoteName));
    const officialUrl = match?.url ?? product.priceSourceUrl;
    const officialUrlMatchesSku = Boolean(officialUrl && /^https:\/\/www\.carrefour\.tn\//i.test(officialUrl) &&
      officialUrl.includes(product.sku ?? ""));
    if (!match || !nameMatchesSku || !officialUrlMatchesSku) {
      needsReview += 1;
      errors.push(`${product.sku ?? product.name}: correspondance SKU, nom ou URL à vérifier.`);
      const { error: reviewError } = await supabase.from("Product").update({
        priceStatus: "needs_review",
        updatedAt: now,
        ...(product.status === "published" ? { status: "draft" } : {}),
      }).eq("id", product.id);
      throwDatabaseError(reviewError, `Could not flag price verification for ${product.id}`);
      continue;
    }
    await validateProductPromotionPrice(product.id, product.categoryId, match.priceTnd);
    const { error: updateError } = await supabase.from("Product").update({
      priceTnd: match.priceTnd,
      priceStatus: "verified",
      priceSourceName: "Carrefour Tunisie",
      priceSourceUrl: officialUrl,
      pricePackageSize: product.pricePackageSize || pricePackageSize(product.name, product.unit),
      priceVerifiedAt: now,
      lastVerifiedAt: now,
      updatedAt: now,
    }).eq("id", product.id);
    throwDatabaseError(updateError, `Could not save verified price for ${product.id}`);
    verified += 1;
  }
  needsReview += products.length - withSku.length;
  response.json({ verified, needsReview, errors });
});

router.post("/products/verify-images", async (request, response) => {
  const input = z.object({
    ids: z.array(z.string().min(1)).min(1).max(100).refine((ids) => new Set(ids).size === ids.length),
  }).parse(request.body);
  const { data, error } = await supabase.from("Product")
    .select("id,status,imageStatus,images:ProductImage(url)").in("id", input.ids);
  throwDatabaseError(error, "Could not load product images for verification");
  const products = (data ?? []) as unknown as {
    id: string;
    status: string;
    imageStatus: string;
    images: { url: string }[] | null;
  }[];
  if (products.length !== input.ids.length) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", "One or more selected products do not exist.");
  }
  const allowedOrigin = new URL(config.SUPABASE_URL).origin;
  let reachable = 0;
  let needsReview = 0;
  const errors: string[] = [];
  for (const product of products) {
    if (!product.images?.length) {
      needsReview += 1;
      errors.push(`${product.id}: aucune image associée.`);
      if (product.imageStatus !== "missing") {
        const { error: updateError } = await supabase.from("Product").update({
          imageStatus: "missing",
          imageVerifiedAt: null,
          updatedAt: new Date().toISOString(),
          ...(product.status === "published" ? { status: "draft" } : {}),
        }).eq("id", product.id);
        throwDatabaseError(updateError, `Could not mark missing image for ${product.id}`);
      }
      continue;
    }
    let allReachable = true;
    for (const image of product.images) {
      let imageUrl: URL;
      try {
        imageUrl = new URL(image.url);
      } catch {
        allReachable = false;
        continue;
      }
      if (imageUrl.origin !== allowedOrigin ||
          !imageUrl.pathname.startsWith(`/storage/v1/object/public/${imageBucket}/`)) {
        allReachable = false;
        continue;
      }
      const imageResponse = await fetch(imageUrl, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
      if (!imageResponse.ok) allReachable = false;
    }
    if (allReachable) {
      reachable += 1;
      if (product.imageStatus !== "verified") needsReview += 1;
      continue;
    }
    needsReview += 1;
    errors.push(`${product.id}: lien photo indisponible ou non conforme au stockage MARCHA.`);
    const { error: updateError } = await supabase.from("Product").update({
      imageStatus: "needs_review",
      imageVerifiedAt: null,
      updatedAt: new Date().toISOString(),
      ...(product.status === "published" ? { status: "draft" } : {}),
    }).eq("id", product.id);
    throwDatabaseError(updateError, `Could not flag unreachable image for ${product.id}`);
  }
  response.json({ reachable, needsReview, errors });
});

async function applyStockUpdates(updates: { id: string; quantity: number }[], note: string) {
  const ids = updates.map((update) => update.id);
  const { data, error } = await supabase.from("Inventory")
    .select("id,productId,quantity,reservedQty,product:Product(id,status)")
    .in("productId", ids);
  throwDatabaseError(error, "Could not load selected inventory");
  const inventoryRows = (data ?? []) as unknown as {
    id: string;
    productId: string;
    quantity: number;
    reservedQty: number;
    product: { id: string; status: string } | null;
  }[];
  const inventoryByProduct = new Map(inventoryRows.map((item) => [item.productId, item]));
  if (inventoryByProduct.size !== ids.length) {
    throw new HttpError(404, "INVENTORY_NOT_FOUND", "Inventory for one or more selected products was not found.");
  }
  for (const update of updates) {
    const inventory = inventoryByProduct.get(update.id)!;
    if (update.quantity < Number(inventory.reservedQty)) {
      throw new HttpError(409, "STOCK_RESERVED", "A stock quantity cannot be lower than its reserved quantity.");
    }
  }

  const updated: string[] = [];
  const failed: { id: string; message: string }[] = [];
  for (const update of updates) {
    const inventory = inventoryByProduct.get(update.id)!;
    const now = new Date().toISOString();
    const quantityDelta = update.quantity - Number(inventory.quantity);
    const { error: updateError } = await supabase.from("Inventory").update({
      quantity: update.quantity,
      updatedAt: now,
    }).eq("id", inventory.id);
    if (updateError) {
      console.error(JSON.stringify({
        event: "inventory.bulk_update_failed",
        productId: update.id,
        stage: "inventory_update",
        message: updateError.message,
      }));
      failed.push({ id: update.id, message: "Stock non enregistré; consultez les logs serveur." });
      continue;
    }
    const { error: movementError } = await supabase.from("InventoryMovement").insert({
      id: randomUUID(),
      inventoryId: inventory.id,
      type: "adjustment",
      quantityDelta,
      reservedDelta: 0,
      note,
    });
    if (movementError) {
      const { error: rollbackError } = await supabase.from("Inventory").update({
        quantity: inventory.quantity,
        updatedAt: new Date().toISOString(),
      }).eq("id", inventory.id);
      console.error(JSON.stringify({
        event: "inventory.bulk_update_failed",
        productId: update.id,
        stage: "movement_insert",
        message: movementError.message,
        rollbackError: rollbackError?.message,
      }));
      if (rollbackError) {
        failed.push({ id: update.id, message: "Échec du journal et du retour arrière; vérifiez immédiatement ce stock." });
      } else {
        failed.push({ id: update.id, message: "Stock annulé car son journal de vérification a échoué." });
      }
      continue;
    }

    updated.push(update.id);
  }
  return { updated, failed };
}

router.patch("/products/bulk-stock", async (request, response) => {
  const input = z.object({
    updates: z.array(z.object({
      id: z.string().min(1),
      quantity: z.coerce.number().finite().min(0).max(100000000),
    })).min(1).max(100).refine((updates) => new Set(updates.map((item) => item.id)).size === updates.length),
  }).parse(request.body);
  const { updated, failed } = await applyStockUpdates(
    input.updates,
    "Stock physique confirmé par administrateur via mise à jour en lot.",
  );

  response.status(failed.length ? 207 : 200).json({ updated, failed });
});

const stockCsvHeaders = ["product_name", "sku", "stock_quantity"];
const stockCsvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
}).single("file");

router.post("/products/import-stock-csv", stockCsvUpload, async (request, response) => {
  const file = request.file;
  if (!file) throw new HttpError(400, "CSV_REQUIRED", "Sélectionnez un fichier CSV.");
  if (!file.originalname.toLocaleLowerCase().endsWith(".csv")) {
    throw new HttpError(400, "INVALID_CSV_FILE", "Le fichier doit avoir l’extension .csv.");
  }

  let rows;
  try {
    rows = parseCsvRecords(file.buffer.toString("utf8"), stockCsvHeaders, file.originalname);
  } catch (error) {
    throw new HttpError(400, "INVALID_CSV", error instanceof Error ? error.message : "Le fichier CSV est invalide.");
  }
  if (rows.length === 0 || rows.length > 1000) {
    throw new HttpError(400, "INVALID_CSV_ROW_COUNT", "Le CSV doit contenir entre 1 et 1000 lignes.");
  }

  const { data: products, error: productsError } = await supabase.from("Product").select("id,name,sku");
  throwDatabaseError(productsError, "Could not load products for stock import");
  const bySku = new Map((products ?? []).filter((product) => product.sku).map((product) => [product.sku as string, product]));
  const byName = new Map<string, typeof products>();
  for (const product of products ?? []) {
    const key = product.name.trim();
    byName.set(key, [...(byName.get(key) ?? []), product]);
  }

  const matched: { id: string; quantity: number }[] = [];
  const notFound: string[] = [];
  const ambiguous: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const name = row.product_name.trim();
    const sku = row.sku.trim();
    const quantity = Number(row.stock_quantity);
    if (!Number.isFinite(quantity) || quantity < 0 || quantity > 100000000) {
      invalid.push(`Ligne ${rowNumber} (${name || sku}) : quantité invalide ou négative.`);
      return;
    }
    const bySkuMatch = sku ? bySku.get(sku) : undefined;
    const byNameMatches = !bySkuMatch && name ? byName.get(name) ?? [] : [];
    const product = bySkuMatch ?? (byNameMatches.length === 1 ? byNameMatches[0] : undefined);
    if (!product) {
      if (byNameMatches.length > 1) {
        ambiguous.push(`Ligne ${rowNumber} (${name}) : plusieurs produits portent ce nom, précisez le SKU.`);
      } else {
        notFound.push(`Ligne ${rowNumber} : aucun produit ne correspond à "${name || sku}".`);
      }
      return;
    }
    if (seen.has(product.id)) {
      invalid.push(`Ligne ${rowNumber} (${name || sku}) : produit déjà mis à jour par une ligne précédente de ce fichier.`);
      return;
    }
    seen.add(product.id);
    matched.push({ id: product.id, quantity });
  });

  const { updated, failed } = matched.length
    ? await applyStockUpdates(matched, "Stock physique confirmé par administrateur via import CSV.")
    : { updated: [], failed: [] };

  response.status(failed.length || notFound.length || ambiguous.length || invalid.length ? 207 : 200).json({
    updated: updated.length,
    failed: failed.length,
    notFound,
    ambiguous,
    invalid,
  });
});

type ImageKind = "products" | "categories" | "promotions";

async function convertImageBuffer(buffer: Buffer): Promise<Buffer> {
  try {
    const image = sharp(buffer, { limitInputPixels: 40000000, failOn: "error" });
    const metadata = await image.metadata();
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
      throw new HttpError(400, "INVALID_IMAGE_CONTENT", "The uploaded file is not a supported image.");
    }
    return await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 }).toBuffer();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "INVALID_IMAGE_CONTENT", "One or more images could not be decoded.");
  }
}

async function storeConvertedImages(images: Buffer[], kind: ImageKind) {
  const storage = supabase.storage.from(imageBucket);
  const uploadedPaths: string[] = [];
  try {
    for (const image of images) {
      const objectPath = `${kind}/${randomUUID()}.webp`;
      const { error } = await storage.upload(objectPath, image, {
        cacheControl: "31536000",
        contentType: "image/webp",
        upsert: false,
      });
      throwDatabaseError(error, "Could not upload image to Supabase Storage");
      uploadedPaths.push(objectPath);
    }
  } catch (error) {
    if (uploadedPaths.length) {
      const { error: cleanupError } = await storage.remove(uploadedPaths);
      if (cleanupError) console.error("Could not clean up partially uploaded images:", cleanupError.message);
    }
    throw error;
  }
  return uploadedPaths.map((objectPath, sortOrder) => ({
    url: storage.getPublicUrl(objectPath).data.publicUrl,
    sortOrder,
  }));
}

async function convertAndStoreImage(buffer: Buffer, kind: ImageKind) {
  const converted = await convertImageBuffer(buffer);
  const [stored] = await storeConvertedImages([converted], kind);
  return stored;
}

const MAX_EXTERNAL_IMAGE_BYTES = 8 * 1024 * 1024;

function isPrivateOrReservedAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    const [a, b] = address.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const lower = address.toLowerCase();
  if (lower === "::1") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("::ffff:")) return isPrivateOrReservedAddress(lower.slice(7));
  return false;
}

async function fetchExternalImage(targetUrl: string, allowedHosts?: string[]): Promise<Buffer> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new HttpError(400, "INVALID_IMAGE_URL", "Provide a valid image URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new HttpError(400, "INVALID_IMAGE_URL", "Image URLs must use https.");
  }
  if (allowedHosts && !allowedHosts.includes(parsed.hostname)) {
    throw new HttpError(400, "INVALID_IMAGE_URL", "This image host is not allowed.");
  }
  let resolved: { address: string }[];
  try {
    resolved = await dns.lookup(parsed.hostname, { all: true });
  } catch {
    throw new HttpError(400, "INVALID_IMAGE_URL", "Could not resolve the image host.");
  }
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedAddress(entry.address))) {
    throw new HttpError(400, "INVALID_IMAGE_URL", "This image host is not reachable from the server.");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const externalResponse = await fetch(parsed.toString(), { signal: controller.signal, redirect: "error" });
    if (!externalResponse.ok) throw new HttpError(400, "IMAGE_FETCH_FAILED", "Could not download the image.");
    const contentType = externalResponse.headers.get("content-type") ?? "";
    if (!/^image\/(jpeg|png|webp)/i.test(contentType)) {
      throw new HttpError(400, "INVALID_IMAGE_CONTENT", "The URL did not return a JPG, PNG, or WebP image.");
    }
    const contentLength = Number(externalResponse.headers.get("content-length") ?? "0");
    if (contentLength > MAX_EXTERNAL_IMAGE_BYTES) {
      throw new HttpError(400, "IMAGE_TOO_LARGE", "The image is larger than 8 MB.");
    }
    const arrayBuffer = await externalResponse.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_EXTERNAL_IMAGE_BYTES) {
      throw new HttpError(400, "IMAGE_TOO_LARGE", "The image is larger than 8 MB.");
    }
    return Buffer.from(arrayBuffer);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "IMAGE_FETCH_FAILED", "Could not download the image from this URL. Direct links only; redirects are not followed.");
  } finally {
    clearTimeout(timeout);
  }
}

router.post("/uploads", upload.array("images", 8), async (request, response) => {
  const files = request.files as Express.Multer.File[] | undefined;
  if (!files?.length) throw new HttpError(400, "IMAGES_REQUIRED", "Select at least one JPG, PNG, or WebP image.");
  const kind = z.enum(["products", "categories", "promotions"]).default("products").parse(request.body.kind);
  const converted = await Promise.all(files.map((file) => convertImageBuffer(file.buffer)));
  const images = await storeConvertedImages(converted, kind);
  response.status(201).json({ images });
});

const imageUrlFetchSchema = z.object({ url: z.string().url().max(2048) });

router.post("/images/fetch-url", async (request, response) => {
  const { url } = imageUrlFetchSchema.parse(request.body);
  const buffer = await fetchExternalImage(url);
  const image = await convertAndStoreImage(buffer, "products");
  response.status(201).json({ image });
});

type PexelsPhoto = {
  id: number;
  photographer: string;
  url: string;
  src: { medium: string; large: string; original: string };
};

router.get("/images/search", async (request, response) => {
  if (!config.PEXELS_API_KEY) {
    throw new HttpError(503, "IMAGE_SEARCH_NOT_CONFIGURED", "Image search is not configured. Add PEXELS_API_KEY to the server environment.");
  }
  const query = z.string().trim().min(2).max(120).parse(request.query.q);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let payload: { photos?: PexelsPhoto[] };
  try {
    const pexelsResponse = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=12`, {
      headers: { Authorization: config.PEXELS_API_KEY },
      signal: controller.signal,
    });
    if (!pexelsResponse.ok) throw new HttpError(502, "IMAGE_SEARCH_FAILED", "The image search service did not respond.");
    payload = await pexelsResponse.json() as { photos?: PexelsPhoto[] };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "IMAGE_SEARCH_FAILED", "The image search service did not respond.");
  } finally {
    clearTimeout(timeout);
  }
  response.json({
    results: (payload.photos ?? []).map((photo) => ({
      id: photo.id,
      thumbnailUrl: photo.src.medium,
      previewUrl: photo.src.large,
      importUrl: photo.src.original,
      photographer: photo.photographer,
      pageUrl: photo.url,
    })),
  });
});

const imageImportSchema = z.object({
  importUrl: z.string().url().max(2048),
  pageUrl: z.string().url().max(2048),
  photographer: z.string().trim().min(1).max(160),
});

router.post("/images/import", async (request, response) => {
  const input = imageImportSchema.parse(request.body);
  const buffer = await fetchExternalImage(input.importUrl, ["images.pexels.com"]);
  const image = await convertAndStoreImage(buffer, "products");
  response.status(201).json({
    image,
    imageSourceName: "Pexels",
    imageSourceUrl: input.pageUrl,
    imageUsageRights: `Pexels License — usage commercial libre, attribution non obligatoire. Photo par ${input.photographer} sur Pexels.`,
  });
});

router.get("/categories", async (_request, response) => {
  const [{ data: categories, error }, { data: products, error: productError }] = await Promise.all([
    supabase.from("Category").select("*").order("sortOrder").order("name"),
    supabase.from("Product").select("categoryId"),
  ]);
  throwDatabaseError(error, "Could not load categories");
  throwDatabaseError(productError, "Could not count products by category");
  const counts = new Map<string, number>();
  for (const product of products ?? []) counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
  response.json({
    categories: (categories ?? []).map((category) => ({
      ...category, _count: { products: counts.get(category.id) ?? 0 },
    })),
  });
});

router.post("/categories", async (request, response) => {
  const input = categorySchema.parse(request.body);
  await validateCategoryParent(input.parentId);
  const now = new Date().toISOString();
  const { data: category, error } = await supabase.from("Category").insert({
    id: randomUUID(), ...input, slug: input.slug ?? `${slugify(input.name)}-${randomUUID().slice(0, 6)}`,
    createdAt: now, updatedAt: now,
  }).select("*").single();
  if (error?.code === "23505") throw new HttpError(409, "CATEGORY_SLUG_IN_USE", "This category slug is already in use.");
  throwDatabaseError(error, "Could not create category");
  if (!category) throw new Error("Could not create category: no category was returned.");
  response.status(201).json({ category });
});

router.patch("/categories/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const input = categoryUpdateSchema.parse(request.body);
  if (input.parentId !== undefined) await validateCategoryParent(input.parentId, id);
  const update = {
    ...input,
    ...(input.name && input.slug === undefined ? { slug: `${slugify(input.name)}-${randomUUID().slice(0, 6)}` } : {}),
    updatedAt: new Date().toISOString(),
  };
  const { data: category, error } = await supabase.from("Category").update(update)
    .eq("id", id).select("*").maybeSingle();
  if (error?.code === "23505") throw new HttpError(409, "CATEGORY_SLUG_IN_USE", "This category slug is already in use.");
  throwDatabaseError(error, "Could not update category");
  if (!category) throw new HttpError(404, "CATEGORY_NOT_FOUND", "This category does not exist.");
  response.json({ category });
});

router.delete("/categories/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { count: childCount, error: childError } = await supabase.from("Category")
    .select("id", { count: "exact", head: true }).eq("parentId", id);
  throwDatabaseError(childError, "Could not check category subcategories");
  if ((childCount ?? 0) > 0) {
    throw new HttpError(409, "CATEGORY_HAS_CHILDREN", "Move or delete this category's subcategories before deleting it.");
  }
  const { count, error: countError } = await supabase.from("Product")
    .select("id", { count: "exact", head: true }).eq("categoryId", id);
  throwDatabaseError(countError, "Could not check category products");
  if ((count ?? 0) > 0) {
    throw new HttpError(409, "CATEGORY_IN_USE", "Move or archive this category's products before deleting it.");
  }
  const { data: category, error: categoryError } = await supabase.from("Category")
    .delete().eq("id", id).select("id").maybeSingle();
  throwDatabaseError(categoryError, "Could not delete category");
  if (!category) throw new HttpError(404, "CATEGORY_NOT_FOUND", "This category does not exist.");
  response.status(204).end();
});

router.get("/inventory", async (request, response) => {
  const query = z.object({
    search: z.string().trim().max(120).optional(),
    lowStock: z.coerce.boolean().default(false),
  }).parse(request.query);
  const { data, error } = await supabase.from("Inventory")
    .select("*, product:Product(id,name,unit,status)").order("updatedAt", { ascending: false });
  throwDatabaseError(error, "Could not load inventory");
  let mapped = (data ?? []).map((item) => {
    const quantity = Number(item.quantity);
    const reservedQty = Number(item.reservedQty);
    return {
      product: item.product,
      quantity,
      reservedQty,
      availableQuantity: quantity - reservedQty,
      lowStockAt: Number(item.lowStockAt),
      isLowStock: quantity - reservedQty <= Number(item.lowStockAt),
      updatedAt: item.updatedAt,
    };
  });
  if (query.search) {
    const search = query.search.toLocaleLowerCase();
    mapped = mapped.filter((item) => item.product.name.toLocaleLowerCase().includes(search));
  }
  response.json({ inventory: query.lowStock ? mapped.filter((item) => item.isLowStock) : mapped });
});

router.patch("/inventory/:productId", async (request, response) => {
  const productId = z.string().min(1).max(100).parse(request.params.productId);
  const input = z.object({
    quantity: z.coerce.number().finite().min(0).max(100000000),
    lowStockAt: z.coerce.number().finite().min(0).max(100000000).optional(),
    note: z.string().trim().max(500).optional(),
  }).parse(request.body);
  const { data: inventory, error: inventoryError } = await supabase.from("Inventory")
    .select("*, product:Product(id,name,unit,status)").eq("productId", productId).maybeSingle();
  throwDatabaseError(inventoryError, "Could not load inventory");
  if (!inventory) throw new HttpError(404, "INVENTORY_NOT_FOUND", "Inventory for this product was not found.");
  if (input.quantity < Number(inventory.reservedQty)) {
    throw new HttpError(409, "STOCK_RESERVED", "Available stock cannot be reduced below quantities reserved for orders.");
  }
  const quantityDelta = input.quantity - Number(inventory.quantity);
  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase.from("Inventory").update({
    quantity: input.quantity,
    ...(input.lowStockAt === undefined ? {} : { lowStockAt: input.lowStockAt }),
    updatedAt: now,
  }).eq("id", inventory.id).select("*, product:Product(id,name,unit,status)").single();
  throwDatabaseError(updateError, "Could not update inventory");
  if (!updated) throw new Error("Could not update inventory: no inventory was returned.");
  const { error: movementError } = await supabase.from("InventoryMovement").insert({
    id: randomUUID(),
    inventoryId: inventory.id,
    type: "adjustment",
    quantityDelta,
    reservedDelta: 0,
    note: input.note || "Stock quantity confirmed by administrator.",
  });
  if (movementError) {
    const { error: rollbackError } = await supabase.from("Inventory").update({
      quantity: inventory.quantity,
      lowStockAt: inventory.lowStockAt,
      updatedAt: new Date().toISOString(),
    }).eq("id", inventory.id);
    if (rollbackError) {
      throw new Error(`Could not record stock verification (${movementError.message}) or restore inventory (${rollbackError.message}).`);
    }
    throw new Error(`Stock update rolled back because verification history could not be saved: ${movementError.message}`);
  }
  response.json({
    inventory: {
      product: updated.product,
      quantity: Number(updated.quantity),
      reservedQty: Number(updated.reservedQty),
      availableQuantity: Number(updated.quantity) - Number(updated.reservedQty),
      lowStockAt: Number(updated.lowStockAt),
    },
  });
});

const supplierInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().email().max(254).nullable().optional(),
  phone: z.string().trim().regex(/^(?:\+216)?[24579]\d{7}$/).nullable().optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  status: z.enum(["pending", "approved", "rejected", "suspended"]).optional(),
  commissionBps: z.coerce.number().int().min(0).max(10000).optional(),
});

router.get("/suppliers", async (request, response) => {
  const status = z.enum(["pending", "approved", "rejected", "suspended"]).optional().parse(request.query.status);
  const [{ data: suppliers, error }, { data: products, error: productError }] = await Promise.all([
    status
      ? supabase.from("Supplier").select("*").eq("status", status).order("createdAt", { ascending: false }).order("id", { ascending: false })
      : supabase.from("Supplier").select("*").order("createdAt", { ascending: false }).order("id", { ascending: false }),
    supabase.from("Product").select("supplierId"),
  ]);
  throwDatabaseError(error, "Could not load suppliers");
  throwDatabaseError(productError, "Could not count supplier products");
  const counts = new Map<string, number>();
  for (const product of products ?? []) {
    if (product.supplierId) counts.set(product.supplierId, (counts.get(product.supplierId) ?? 0) + 1);
  }
  response.json({
    suppliers: (suppliers ?? []).map((supplier) => ({
      ...supplier, _count: { products: counts.get(supplier.id) ?? 0 },
    })),
  });
});

router.post("/suppliers", async (request, response) => {
  const input = supplierInputSchema.parse(request.body);
  const now = new Date().toISOString();
  const { data: supplier, error } = await supabase.from("Supplier").insert({
    id: randomUUID(),
    name: input.name,
    slug: `${slugify(input.name)}-${randomUUID().slice(0, 8)}`,
    email: input.email ?? null,
    phone: input.phone ?? null,
    description: input.description ?? null,
    address: input.address ?? null,
    status: input.status ?? "pending",
    commissionBps: input.commissionBps ?? 0,
    createdAt: now,
    updatedAt: now,
  }).select("*").single();
  throwDatabaseError(error, "Could not create supplier");
  if (!supplier) throw new Error("Could not create supplier: no supplier was returned.");
  response.status(201).json({ supplier });
});

router.patch("/suppliers/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const input = supplierInputSchema.partial().parse(request.body);
  const { data: supplier, error } = await supabase.from("Supplier").update({
    ...input,
    ...(input.name ? { slug: `${slugify(input.name)}-${randomUUID().slice(0, 8)}` } : {}),
    updatedAt: new Date().toISOString(),
  }).eq("id", id).select("*").maybeSingle();
  throwDatabaseError(error, "Could not update supplier");
  if (!supplier) throw new HttpError(404, "SUPPLIER_NOT_FOUND", "This supplier does not exist.");
  response.json({ supplier });
});

router.get("/orders", async (request, response) => {
  const status = z.enum(["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled"])
    .optional().parse(request.query.status);
  let orderQuery = supabase.from("Order")
    .select("*, user:User!userId(id,firstName,lastName,email,phone), address:Address(*), items:OrderItem(*), payments:Payment(*)")
    .order("createdAt", { ascending: false }).limit(100);
  if (status) orderQuery = orderQuery.eq("status", status);
  const { data, error } = await orderQuery;
  throwDatabaseError(error, "Could not load orders");
  response.json({
    orders: (data ?? []).map((order) => ({
      ...order,
      subtotalTnd: Number(order.subtotalTnd),
      deliveryFeeTnd: Number(order.deliveryFeeTnd),
      totalTnd: Number(order.totalTnd),
      items: [...(order.items ?? [])].sort((left, right) => left.createdAt.localeCompare(right.createdAt)).map((item) => ({
        ...item,
        quantity: Number(item.quantity),
        unitPriceTnd: Number(item.unitPriceTnd),
        lineTotalTnd: Number(item.lineTotalTnd),
      })),
      payments: [...(order.payments ?? [])].sort((left, right) => right.createdAt.localeCompare(left.createdAt)).map((payment) => ({
        ...payment, amountTnd: Number(payment.amountTnd),
      })),
    })),
  });
});

router.patch("/orders/:id/status", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { status } = z.object({
    status: z.enum(["pending", "confirmed", "preparing", "ready", "out_for_delivery", "delivered", "cancelled"]),
  }).parse(request.body);
  const { data: order, error: updateError } = await supabase.rpc("transition_order_status_with_refund", {
    p_order_id: id,
    p_new_status: status,
    p_actor: request.userId,
  });
  if (updateError) {
    if (updateError.message.includes("ORDER_NOT_FOUND")) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
    }
    if (updateError.message.includes("INVALID_ORDER_TRANSITION")) {
      throw new HttpError(409, "INVALID_ORDER_TRANSITION", "This order cannot move to the requested status.");
    }
    if (updateError.message.includes("ORDER_RESERVATION_MISSING")) {
      throw new HttpError(409, "ORDER_RESERVATION_MISSING", "Reserved stock is missing for one or more order items.");
    }
    throw new Error(`Could not update order status: ${updateError.message}`);
  }
  if (!order) throw new Error("Could not update order status: no order was returned.");
  const refundedTnd = Number((order as { refundedTnd?: number }).refundedTnd ?? 0);
  await logActivity(request, {
    action: "order_status_changed",
    entityType: "order",
    entityId: id,
    summary: `Commande ${(order as { orderNumber?: string }).orderNumber ?? id} → ${status}${refundedTnd > 0 ? ` (crédit remboursé : ${refundedTnd.toFixed(3)} TND)` : ""}`,
    details: { status, refundedTnd },
  });
  response.json({ order });
});

router.patch("/orders/:id/assign", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { employeeId } = z.object({ employeeId: z.string().min(1).max(100).nullable() }).parse(request.body);
  if (employeeId) {
    const roleId = await loadEmployeeRoleId();
    const { data: assignment, error: roleError } = await supabase.from("UserRole").select("userId")
      .eq("userId", employeeId).eq("roleId", roleId).maybeSingle();
    throwDatabaseError(roleError, "Could not check employee");
    if (!assignment) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "This employee does not exist.");
  }
  const { data: order, error } = await supabase.from("Order")
    .update({ assignedEmployeeId: employeeId, updatedAt: new Date().toISOString() })
    .eq("id", id).select("id,orderNumber,assignedEmployeeId").maybeSingle();
  if (error && /assignedEmployeeId/.test(error.message)) {
    throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply migration 20261220200000_pos_security_finance.sql to assign orders.");
  }
  throwDatabaseError(error, "Could not assign order");
  if (!order) throw new HttpError(404, "ORDER_NOT_FOUND", "This order does not exist.");
  if (employeeId) {
    await notify(employeeId, {
      type: "order_assigned",
      title: "Nouvelle commande assignée",
      body: `La commande ${order.orderNumber} vous a été assignée.`,
      link: "/employe",
    });
  }
  await logActivity(request, {
    action: "order_assigned",
    entityType: "order",
    entityId: id,
    summary: employeeId ? `Commande ${order.orderNumber} assignée à un employé` : `Commande ${order.orderNumber} désassignée`,
    details: { employeeId },
  });
  response.json({ order });
});

router.get("/customers", async (request, response) => {
  const search = z.string().trim().max(120).optional().parse(request.query.search);
  const [{ data: assignments, error: assignmentError }, { data: roles, error: roleError }, { data: employeeRole, error: employeeRoleError }] = await Promise.all([
    supabase.from("UserRole").select("userId,roleId"),
    supabase.from("Role").select("id").eq("name", "customer").maybeSingle(),
    supabase.from("Role").select("id").eq("name", "employee").maybeSingle(),
  ]);
  throwDatabaseError(assignmentError, "Could not load user role assignments");
  throwDatabaseError(roleError, "Could not load customer role");
  throwDatabaseError(employeeRoleError, "Could not load employee role");
  const customerRoleId = roles?.id;
  const employeeIds = new Set((assignments ?? [])
    .filter((assignment) => employeeRole && assignment.roleId === employeeRole.id)
    .map((assignment) => assignment.userId));
  const customerIds = (assignments ?? [])
    .filter((assignment) => assignment.roleId === customerRoleId)
    .map((assignment) => assignment.userId);
  if (!customerIds.length) {
    response.json({ customers: [] });
    return;
  }
  // Before migration 20261222120000 there is no account number or transfer limit.
  const loadCustomers = (columns: string) => supabase.from("User").select(columns)
    .in("id", customerIds).order("createdAt", { ascending: false }).limit(100);
  const baseColumns = "id,email,firstName,lastName,phone,isActive,createdAt,walletBalanceTnd";
  let customerResult = await loadCustomers(`${baseColumns},accountNumber,transferDailyLimitTnd`);
  if (customerResult.error && /accountNumber|transferDailyLimitTnd/.test(customerResult.error.message)) customerResult = await loadCustomers(baseColumns);
  throwDatabaseError(customerResult.error, "Could not load customers");
  const users = (customerResult.data ?? []) as unknown as {
    id: string; email: string; firstName: string | null; lastName: string | null; phone: string | null; isActive: boolean;
    createdAt: string; walletBalanceTnd: number; accountNumber?: string; transferDailyLimitTnd?: number;
  }[];
  const searchDigits = search?.replace(/\s+/g, "") ?? "";
  const matchingUsers = users.filter((user) => !search ||
    [user.email, user.firstName, user.lastName].some((value) => value?.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    || (/^\d{3,10}$/.test(searchDigits) && Boolean(user.accountNumber?.includes(searchDigits))),
  );
  const ids = matchingUsers.map((user) => user.id);
  const { data: orders, error: countError } = ids.length
    ? await supabase.from("Order").select("userId").in("userId", ids)
    : { data: [], error: null };
  throwDatabaseError(countError, "Could not count customer orders");
  const orderCounts = new Map<string, number>();
  for (const order of orders ?? []) orderCounts.set(order.userId, (orderCounts.get(order.userId) ?? 0) + 1);
  response.json({
    customers: matchingUsers.map((user) => ({
      ...user, walletBalanceTnd: Number(user.walletBalanceTnd ?? 0),
      transferDailyLimitTnd: user.transferDailyLimitTnd === undefined ? null : Number(user.transferDailyLimitTnd),
      isEmployee: employeeIds.has(user.id), _count: { orders: orderCounts.get(user.id) ?? 0 },
    })),
  });
});

router.patch("/customers/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const body = z.object({
    isActive: z.boolean().optional(),
    transferDailyLimitTnd: z.union([z.number(), z.string()]).optional(),
  }).refine((value) => value.isActive !== undefined || value.transferDailyLimitTnd !== undefined, "Nothing to update.")
    .parse(request.body);
  const changes: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (body.isActive !== undefined) changes.isActive = body.isActive;

  let previousLimit: number | null = null;
  if (body.transferDailyLimitTnd !== undefined) {
    const limit = parseDailyLimitTnd(body.transferDailyLimitTnd);
    if (limit === null) throw new HttpError(400, "INVALID_TRANSFER_LIMIT", "The daily limit must be between 0 and 10 000 TND.");
    changes.transferDailyLimitTnd = limit;
    const { data: before, error: beforeError } = await supabase.from("User").select("transferDailyLimitTnd").eq("id", id).maybeSingle();
    if (beforeError && /transferDailyLimitTnd/.test(beforeError.message)) {
      throw new HttpError(503, "TRANSFER_MIGRATION_REQUIRED", "Apply the latest Supabase migration to enable transfers.");
    }
    throwDatabaseError(beforeError, "Could not load customer");
    previousLimit = before ? Number(before.transferDailyLimitTnd) : null;
  }

  const { data: customer, error } = await supabase.from("User").update(changes)
    .eq("id", id).select(body.transferDailyLimitTnd !== undefined ? "id,email,isActive,transferDailyLimitTnd" : "id,email,isActive").maybeSingle();
  throwDatabaseError(error, "Could not update customer");
  if (!customer) throw new HttpError(404, "CUSTOMER_NOT_FOUND", "This customer does not exist.");
  if (changes.transferDailyLimitTnd !== undefined && previousLimit !== changes.transferDailyLimitTnd) {
    await logActivity(request, {
      action: "transfer_limit_changed",
      entityType: "user",
      entityId: id,
      summary: `Plafond d'envoi par jour : ${(previousLimit ?? 0).toFixed(3)} → ${Number(changes.transferDailyLimitTnd).toFixed(3)} TND`,
      details: { fromTnd: previousLimit, toTnd: changes.transferDailyLimitTnd },
    });
  }
  response.json({ customer });
});

router.patch("/customers/:id/employee", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { isEmployee } = z.object({ isEmployee: z.boolean() }).parse(request.body);
  const { data: role, error: roleError } = await supabase.from("Role").select("id").eq("name", "employee").maybeSingle();
  throwDatabaseError(roleError, "Could not load employee role");
  if (!role) throw new HttpError(503, "ROLES_NOT_CONFIGURED", "The employee role is missing. Apply the latest database migration.");
  const { data: user, error: userError } = await supabase.from("User").select("id").eq("id", id).maybeSingle();
  throwDatabaseError(userError, "Could not load user");
  if (!user) throw new HttpError(404, "CUSTOMER_NOT_FOUND", "This customer does not exist.");
  if (isEmployee) {
    const { error } = await supabase.from("UserRole").upsert({ userId: id, roleId: role.id }, { onConflict: "userId,roleId", ignoreDuplicates: true });
    throwDatabaseError(error, "Could not grant employee role");
  } else {
    const { error } = await supabase.from("UserRole").delete().eq("userId", id).eq("roleId", role.id);
    throwDatabaseError(error, "Could not remove employee role");
  }
  await logActivity(request, {
    action: isEmployee ? "employee_role_granted" : "employee_role_removed",
    entityType: "user",
    entityId: id,
    summary: isEmployee ? "Accès employé accordé" : "Accès employé retiré",
  });
  response.json({ customer: { id, isEmployee } });
});

async function loadEmployeeRoleId(): Promise<string> {
  const { data: role, error } = await supabase.from("Role").select("id").eq("name", "employee").maybeSingle();
  throwDatabaseError(error, "Could not load employee role");
  if (!role) throw new HttpError(503, "ROLES_NOT_CONFIGURED", "The employee role is missing. Apply the latest database migration.");
  return role.id;
}

router.get("/employees", async (_request, response) => {
  const roleId = await loadEmployeeRoleId();
  const { data: assignments, error: assignmentError } = await supabase.from("UserRole").select("userId").eq("roleId", roleId);
  throwDatabaseError(assignmentError, "Could not load employees");
  const ids = (assignments ?? []).map((assignment) => assignment.userId);
  if (!ids.length) {
    response.json({ employees: [] });
    return;
  }
  const [{ data: users, error: userError }, { data: activity, error: activityError }, { data: qrPayments, error: qrError }] = await Promise.all([
    supabase.from("User").select("id,email,firstName,lastName,phone,isActive,createdAt").in("id", ids).order("createdAt", { ascending: false }),
    supabase.from("ActivityLog").select("actorUserId,action,createdAt,details").in("actorUserId", ids).order("createdAt", { ascending: false }).limit(5000),
    supabase.from("PaymentRequest").select("employeeUserId,amountTnd").in("employeeUserId", ids).eq("status", "paid").limit(10000),
  ]);
  throwDatabaseError(userError, "Could not load employees");
  throwDatabaseError(activityError, "Could not load employee activity");
  throwDatabaseError(qrError, "Could not load QR payments");
  const stats = new Map<string, { actions: number; lastActivityAt: string | null; collectedTnd: number }>();
  for (const entry of activity ?? []) {
    const current = stats.get(entry.actorUserId) ?? { actions: 0, lastActivityAt: null, collectedTnd: 0 };
    current.actions += 1;
    current.lastActivityAt ??= entry.createdAt;
    if (entry.action === "payment_collected") current.collectedTnd += Number((entry.details as { amountTnd?: number })?.amountTnd ?? 0);
    stats.set(entry.actorUserId, current);
  }
  for (const payment of qrPayments ?? []) {
    const current = stats.get(payment.employeeUserId) ?? { actions: 0, lastActivityAt: null, collectedTnd: 0 };
    current.collectedTnd += Number(payment.amountTnd);
    stats.set(payment.employeeUserId, current);
  }
  response.json({
    employees: (users ?? []).map((user) => ({
      ...user,
      ...(stats.get(user.id) ?? { actions: 0, lastActivityAt: null, collectedTnd: 0 }),
    })),
  });
});

router.post("/employees", async (request, response) => {
  const input = z.object({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    email: z.string().trim().toLowerCase().email().max(254),
    phone: z.string().trim().regex(/^(?:\+216)?[24579]\d{7}$/).optional().or(z.literal("").transform(() => undefined)),
    password: z.string().min(10).max(128),
  }).parse(request.body);
  const roleId = await loadEmployeeRoleId();

  const { data: existing, error: existingError } = await supabase.from("User").select("id").eq("email", input.email).maybeSingle();
  throwDatabaseError(existingError, "Could not check existing account");
  if (existing) throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists. Use \"Nommer employé\" in Clients instead.");

  const { data: created, error: authError } = await supabase.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { firstName: input.firstName, lastName: input.lastName, phone: input.phone ?? null },
  });
  if (authError || !created.user) {
    if (authError?.status === 422) throw new HttpError(409, "EMAIL_IN_USE", "An account with this email already exists.");
    throw new HttpError(503, "AUTHENTICATION_UNAVAILABLE", "Supabase authentication could not create the account.");
  }

  const now = new Date().toISOString();
  const userId = randomUUID();
  const { error: userError } = await supabase.from("User").insert({
    id: userId,
    authUserId: created.user.id,
    email: input.email,
    passwordHash: null,
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone ?? null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  if (userError) {
    await supabase.auth.admin.deleteUser(created.user.id);
    throw new Error(`Could not create employee profile: ${userError.message}`);
  }
  const { error: roleError } = await supabase.from("UserRole").insert({ userId, roleId });
  if (roleError) {
    await supabase.from("User").delete().eq("id", userId);
    await supabase.auth.admin.deleteUser(created.user.id);
    throw new Error(`Could not assign employee role: ${roleError.message}`);
  }

  await logActivity(request, {
    action: "employee_created",
    entityType: "user",
    entityId: userId,
    summary: `Compte employé créé : ${input.firstName} ${input.lastName} (${input.email})`,
  });
  await notifyAdmins({
    type: "employee_changed",
    title: "Nouveau compte employé",
    body: `${input.firstName} ${input.lastName}`,
    link: "/admin",
  }, request.userId);
  response.status(201).json({ employee: { id: userId, email: input.email, firstName: input.firstName, lastName: input.lastName } });
});

router.patch("/employees/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { isActive } = z.object({ isActive: z.boolean() }).parse(request.body);
  const { data: user, error } = await supabase.from("User").update({ isActive, updatedAt: new Date().toISOString() })
    .eq("id", id).select("id,firstName,lastName,isActive").maybeSingle();
  throwDatabaseError(error, "Could not update employee");
  if (!user) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "This employee does not exist.");
  if (!isActive) {
    // A suspended employee's open amount can no longer be paid.
    const { error: cancelError } = await supabase.from("PaymentRequest").update({ status: "cancelled" })
      .eq("employeeUserId", id).eq("status", "pending");
    throwDatabaseError(cancelError, "Could not cancel the employee's open payment");
  }
  await notifyAdmins({
    type: "employee_changed",
    title: isActive ? "Employé réactivé" : "Employé désactivé",
    body: `${user.firstName} ${user.lastName}`,
    link: "/admin",
  }, request.userId);
  await logActivity(request, {
    action: isActive ? "employee_reactivated" : "employee_deactivated",
    entityType: "user",
    entityId: id,
    summary: `${isActive ? "Compte réactivé" : "Compte désactivé"} : ${user.firstName} ${user.lastName}`,
  });
  response.json({ employee: user });
});

async function loadEmployee(id: string) {
  const roleId = await loadEmployeeRoleId();
  const { data: assignment, error: roleError } = await supabase.from("UserRole").select("userId")
    .eq("userId", id).eq("roleId", roleId).maybeSingle();
  throwDatabaseError(roleError, "Could not check employee");
  if (!assignment) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "This employee does not exist.");
  const { data: user, error } = await supabase.from("User").select("id,authUserId,firstName,lastName").eq("id", id).maybeSingle();
  throwDatabaseError(error, "Could not load employee");
  if (!user) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "This employee does not exist.");
  return user;
}

router.post("/employees/:id/reset-password", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { password } = z.object({ password: z.string().min(10).max(128) }).parse(request.body);
  const employee = await loadEmployee(id);
  if (!employee.authUserId) throw new HttpError(409, "ACCOUNT_NOT_LINKED", "This account has no sign-in yet.");
  const { error } = await supabase.auth.admin.updateUserById(employee.authUserId, { password });
  if (error) throw new HttpError(503, "AUTHENTICATION_UNAVAILABLE", "Supabase authentication could not change the password.");
  // The password itself is never logged.
  await logActivity(request, {
    action: "employee_password_reset",
    entityType: "user",
    entityId: id,
    summary: `Mot de passe réinitialisé : ${employee.firstName} ${employee.lastName}`,
  });
  await notifyAdmins({
    type: "employee_changed",
    title: "Mot de passe employé réinitialisé",
    body: `${employee.firstName} ${employee.lastName}`,
    link: "/admin",
  }, request.userId);
  response.json({ ok: true });
});

router.post("/employees/:id/regenerate-qr", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const employee = await loadEmployee(id);
  // Cancel the open amount first, then remove the old QR code: printed codes and NFC tags stop working.
  const { error: cancelError } = await supabase.from("PaymentRequest").update({ status: "cancelled" })
    .eq("employeeUserId", id).eq("status", "pending");
  throwDatabaseError(cancelError, "Could not cancel the open payment");
  const { error } = await supabase.from("EmployeePayPoint").delete().eq("employeeUserId", id);
  throwDatabaseError(error, "Could not reset the payment QR code");
  await notify(id, {
    type: "pay_point_reset",
    title: "Nouveau QR code de paiement",
    body: "L'administrateur a remplacé votre QR code. Réimprimez-le et reprogrammez votre badge NFC.",
    link: "/employe",
  });
  await logActivity(request, {
    action: "employee_qr_regenerated",
    entityType: "user",
    entityId: id,
    summary: `QR code de paiement remplacé : ${employee.firstName} ${employee.lastName}`,
  });
  response.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Finance: real money and virtual credit, kept apart
// ---------------------------------------------------------------------------

router.get("/finance", async (request, response) => {
  const period = z.enum(["today", "7d", "30d", "month"]).default("7d").parse(request.query.period || undefined) as FinancePeriod;
  const { from, to } = periodRange(period);
  const { data, error } = await supabase.rpc("finance_summary", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error?.code === "PGRST202") {
    throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply migration 20261220200000_pos_security_finance.sql to see the finance report.");
  }
  throwDatabaseError(error, "Could not load the finance report");
  // Cash and card collected on QR sales without an order (migration 20261220250000).
  // Sales with an order are already counted from their Payment row.
  const summary = data as { realMoney?: { cashTnd: number; cardTnd: number }; daily?: { day: string; cashTnd: number; cardTnd: number }[] };
  const { data: posRows, error: posError } = await supabase.from("PaymentRequest").select("amountTnd,paidAt,collectedMethod")
    .eq("status", "paid").is("orderId", null).in("collectedMethod", ["cash", "card"])
    .gte("paidAt", from.toISOString()).lt("paidAt", to.toISOString());
  if (!posError && summary?.realMoney) {
    for (const row of posRows ?? []) {
      const key = row.collectedMethod === "card" ? "cardTnd" : "cashTnd";
      const amount = Number(row.amountTnd);
      summary.realMoney[key] = Number((Number(summary.realMoney[key]) + amount).toFixed(3));
      const day = summary.daily?.find((entry) => entry.day === tunisDate(new Date(row.paidAt)));
      if (day) day[key] = Number((Number(day[key]) + amount).toFixed(3));
    }
  }
  response.set("Cache-Control", "no-store");
  response.json({ period, from: from.toISOString(), to: to.toISOString(), summary });
});

router.get("/payment-requests", async (request, response) => {
  const input = z.object({
    status: z.enum(["pending", "paid", "cancelled", "expired"]).optional(),
    employeeId: z.string().min(1).max(100).optional(),
    before: z.string().datetime({ offset: true }).optional(),
    limit: z.coerce.number().int().min(5).max(100).default(30),
  }).parse({
    status: request.query.status || undefined,
    employeeId: request.query.employeeId || undefined,
    before: request.query.before || undefined,
    limit: request.query.limit || undefined,
  });
  let query = supabase.from("PaymentRequest").select("*").order("createdAt", { ascending: false }).limit(input.limit);
  if (input.status) query = query.eq("status", input.status);
  if (input.employeeId) query = query.eq("employeeUserId", input.employeeId);
  if (input.before) query = query.lt("createdAt", input.before);
  const { data, error } = await query;
  throwDatabaseError(error, "Could not load QR payments");
  const rows = data ?? [];
  const userIds = [...new Set(rows.flatMap((row) => [row.employeeUserId, row.paidByUserId]).filter(Boolean))];
  const { data: users, error: userError } = userIds.length
    ? await supabase.from("User").select("id,firstName,lastName").in("id", userIds)
    : { data: [], error: null };
  throwDatabaseError(userError, "Could not load names");
  const names = new Map((users ?? []).map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()]));
  response.set("Cache-Control", "no-store");
  response.json({
    requests: rows.map((row) => ({
      id: row.id,
      amountTnd: Number(row.amountTnd),
      description: row.description ?? null,
      orderId: row.orderId ?? null,
      status: row.status === "pending" && new Date(row.expiresAt).getTime() < Date.now() ? "expired" : row.status,
      createdAt: row.createdAt,
      paidAt: row.paidAt ?? null,
      refundedAt: row.refundedAt ?? null,
      method: row.status === "paid" ? row.collectedMethod ?? "wallet" : null,
      employeeName: names.get(row.employeeUserId) ?? "Compte supprimé",
      payerName: row.paidByUserId ? names.get(row.paidByUserId) ?? "Compte supprimé" : null,
    })),
    nextBefore: rows.length === input.limit ? rows[rows.length - 1].createdAt : null,
  });
});

router.get("/payment-requests/:id/receipt", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const found = await paymentRequestReceipt(id);
  if (!found) throw new HttpError(404, "RECEIPT_NOT_FOUND", "This receipt does not exist.");
  response.json({ receipt: found.receipt });
});

router.post("/payment-requests/:id/refund", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { data: existing } = await supabase.from("PaymentRequest").select("*").eq("id", id).maybeSingle();
  if (existing && ["cash", "card"].includes(existing.collectedMethod)) {
    throw new HttpError(409, "REFUND_IN_PERSON", "This sale was paid in cash or by card: refund it the same way, not with MARCHA credit.");
  }
  const { data, error } = await supabase.rpc("refund_payment_request", { p_request_id: id, p_actor: request.userId });
  if (error) {
    if (error.code === "PGRST202") {
      throw new HttpError(503, "PAYMENT_MIGRATION_REQUIRED", "Apply migration 20261220200000_pos_security_finance.sql to refund QR payments.");
    }
    const match = matchPaymentError(error.message);
    if (match) throw new HttpError(match.status, match.code, match.message);
    throw new Error(`Could not refund: ${error.message}`);
  }
  const result = data as { requestId: string; customerUserId: string; employeeUserId: string; amountTnd: number; balanceTnd: number };
  const amount = Number(result.amountTnd);
  await Promise.all([
    notify(result.customerUserId, {
      type: "payment_refunded",
      title: "Paiement remboursé",
      body: `${amount.toFixed(3)} TND ont été remis sur votre crédit MARCHA.`,
      link: "/compte",
    }),
    notify(result.employeeUserId, {
      type: "payment_refunded",
      title: "Vente remboursée",
      body: `Une vente QR de ${amount.toFixed(3)} TND a été remboursée par l'administrateur.`,
      link: "/employe",
    }),
  ]);
  await logActivity(request, {
    action: "pos_refund",
    entityType: "payment_request",
    entityId: result.requestId,
    summary: `Vente QR remboursée : ${amount.toFixed(3)} TND`,
    details: { amountTnd: amount, customerUserId: result.customerUserId, employeeUserId: result.employeeUserId },
  });
  response.json({ amountTnd: amount });
});

const alertActions = ["suspicious_activity", "payment_failed", "recharge_failed"];

router.get("/activity", async (request, response) => {
  const actorId = z.string().min(1).max(100).optional().parse(request.query.actorId || undefined);
  const role = z.enum(["employee", "admin", "customer"]).optional().parse(request.query.role || undefined);
  const alerts = request.query.alerts === "1";
  let query = supabase.from("ActivityLog").select("*").order("createdAt", { ascending: false }).limit(300);
  if (actorId) query = query.eq("actorUserId", actorId);
  if (role) query = query.eq("actorRole", role);
  if (alerts) query = query.in("action", alertActions);
  const { data: entries, error } = await query;
  throwDatabaseError(error, "Could not load activity");
  const actorIds = [...new Set((entries ?? []).map((entry) => entry.actorUserId))];
  const { data: actors, error: actorError } = actorIds.length
    ? await supabase.from("User").select("id,firstName,lastName,email").in("id", actorIds)
    : { data: [], error: null };
  throwDatabaseError(actorError, "Could not load activity authors");
  const names = new Map((actors ?? []).map((actor) => [actor.id, `${actor.firstName} ${actor.lastName}`]));
  response.json({
    activity: (entries ?? []).map((entry) => ({ ...entry, actorName: names.get(entry.actorUserId) ?? "Compte supprimé" })),
  });
});

router.get("/wallet-settings", async (_request, response) => {
  const { data, error } = await supabase.from("Setting").select("value").eq("key", "wallet").maybeSingle();
  throwDatabaseError(error, "Could not load credit settings");
  const value = (data?.value ?? {}) as { signupBonusTnd?: number };
  response.json({ signupBonusTnd: Number(value.signupBonusTnd ?? 0) });
});

router.put("/wallet-settings", async (request, response) => {
  const { signupBonusTnd } = z.object({ signupBonusTnd: z.coerce.number().finite().min(0).max(100000) }).parse(request.body);
  const { error } = await supabase.from("Setting").upsert({
    key: "wallet", value: { signupBonusTnd }, updatedAt: new Date().toISOString(),
  }, { onConflict: "key" });
  throwDatabaseError(error, "Could not save credit settings");
  await logActivity(request, {
    action: "wallet_settings_updated",
    summary: `Bonus de bienvenue fixé à ${signupBonusTnd.toFixed(3)} TND`,
    details: { signupBonusTnd },
  });
  response.json({ signupBonusTnd });
});

router.get("/recharge-codes", async (request, response) => {
  const status = z.enum(["active", "redeemed", "disabled"]).optional().parse(request.query.status || undefined);
  const columns = "id,codeHint,amountTnd,channel,batchLabel,status,redeemedByUserId,redeemedAt,createdAt";
  const listCodes = (select: string) => {
    let query = supabase.from("RechargeCode").select(select).order("createdAt", { ascending: false }).limit(500);
    if (status) query = query.eq("status", status);
    return query;
  };
  // "revealable" needs migration 20261220240000; without it every code is shown as …XXXX.
  let result = await listCodes(`${columns},revealable:codeEncrypted`);
  if (result.error && /codeEncrypted/.test(result.error.message)) result = await listCodes(columns);
  throwDatabaseError(result.error, "Could not load recharge codes");
  const codes = (result.data ?? []) as unknown as { id: string; codeHint: string; amountTnd: number; redeemedByUserId: string | null; revealable?: string | null }[];
  const redeemerIds = [...new Set((codes ?? []).map((code) => code.redeemedByUserId).filter(Boolean))] as string[];
  const { data: redeemers, error: redeemerError } = redeemerIds.length
    ? await supabase.from("User").select("id,firstName,lastName,email").in("id", redeemerIds)
    : { data: [], error: null };
  throwDatabaseError(redeemerError, "Could not load code users");
  const names = new Map((redeemers ?? []).map((user) => [user.id, `${user.firstName} ${user.lastName} (${user.email})`]));
  response.json({
    canReveal: Boolean(config.RECHARGE_CODE_KEY),
    codes: codes.map((code) => ({
      ...code,
      revealable: Boolean(code.revealable) && Boolean(config.RECHARGE_CODE_KEY),
      amountTnd: Number(code.amountTnd),
      redeemedBy: code.redeemedByUserId ? names.get(code.redeemedByUserId) ?? "—" : null,
    })),
  });
});

router.post("/recharge-codes", async (request, response) => {
  const input = z.object({
    count: z.coerce.number().int().min(1).max(500),
    amountTnd: z.coerce.number().finite().positive().max(10000),
    channel: z.enum(["ooredoo", "boutique"]),
    batchLabel: z.string().trim().max(80).optional(),
  }).parse(request.body);
  const codes = new Set<string>();
  while (codes.size < input.count) codes.add(generateRechargeCode());
  const plainCodes = [...codes];
  const secret = config.RECHARGE_CODE_KEY;
  const rows = plainCodes.map((code) => ({
    codeHash: hashRechargeCode(code),
    codeHint: normalizeRechargeCode(code).slice(-4),
    amountTnd: input.amountTnd,
    channel: input.channel,
    batchLabel: input.batchLabel || null,
    createdByUserId: request.userId,
    ...(secret ? { codeEncrypted: encryptRechargeCode(code, secret) } : {}),
  }));
  let { error } = await supabase.from("RechargeCode").insert(rows);
  if (error && secret && /codeEncrypted/.test(error.message)) {
    // Migration 20261220240000 not applied yet: keep the hashes only.
    ({ error } = await supabase.from("RechargeCode").insert(rows.map(({ codeEncrypted: _unused, ...row }) => row)));
  }
  throwDatabaseError(error, "Could not create recharge codes");
  await logActivity(request, {
    action: "recharge_codes_created",
    summary: `${input.count} code(s) ${input.channel} de ${input.amountTnd.toFixed(3)} TND créés${input.batchLabel ? ` · lot « ${input.batchLabel} »` : ""}`,
    details: input,
  });
  // The plain codes are only returned now: the database keeps their hashes only.
  response.status(201).json({ codes: plainCodes, amountTnd: input.amountTnd, channel: input.channel, batchLabel: input.batchLabel ?? "" });
});

// Shows one full code again. Admin only (router-level guard); every view is logged.
router.post("/recharge-codes/:id/reveal", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const secret = config.RECHARGE_CODE_KEY;
  if (!secret) throw new HttpError(503, "CODE_KEY_MISSING", "Add RECHARGE_CODE_KEY to the server environment to show full codes.");
  const { data: code, error } = await supabase.from("RechargeCode")
    .select("id,codeHint,amountTnd,status,codeEncrypted").eq("id", id).maybeSingle();
  if (error && /codeEncrypted/.test(error.message)) {
    throw new HttpError(503, "CODE_MIGRATION_REQUIRED", "Apply migration 20261220240000_recharge_code_reveal.sql to show full codes.");
  }
  throwDatabaseError(error, "Could not load recharge code");
  if (!code) throw new HttpError(404, "CODE_NOT_FOUND", "This code was not found.");
  if (!code.codeEncrypted) throw new HttpError(409, "CODE_NOT_STORED", "This code was created before full codes were kept: only its last 4 characters exist.");
  const plain = decryptRechargeCode(code.codeEncrypted, secret);
  if (!plain) throw new HttpError(409, "CODE_KEY_CHANGED", "This code was saved with another RECHARGE_CODE_KEY and cannot be read.");
  await logActivity(request, {
    action: "recharge_code_revealed",
    entityType: "recharge_code",
    entityId: id,
    summary: `Code …${code.codeHint} (${Number(code.amountTnd).toFixed(3)} TND, ${code.status}) affiché en entier`,
  });
  response.set("Cache-Control", "no-store");
  response.json({ code: plain });
});

router.patch("/recharge-codes/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  z.object({ status: z.literal("disabled") }).parse(request.body);
  const { data: code, error } = await supabase.from("RechargeCode").update({ status: "disabled" })
    .eq("id", id).eq("status", "active").select("id,codeHint,amountTnd").maybeSingle();
  throwDatabaseError(error, "Could not disable recharge code");
  if (!code) throw new HttpError(409, "CODE_NOT_ACTIVE", "Only unused codes can be disabled.");
  await logActivity(request, {
    action: "recharge_code_disabled",
    entityType: "recharge_code",
    entityId: id,
    summary: `Code …${code.codeHint} (${Number(code.amountTnd).toFixed(3)} TND) désactivé`,
  });
  response.json({ code });
});

router.get("/settings", async (_request, response) => {
  const { data: settings, error } = await supabase.from("Setting").select("*").order("key");
  throwDatabaseError(error, "Could not load settings");
  response.json({ settings: settings ?? [] });
});

router.put("/settings", async (request, response) => {
  const input = z.object({
    storeName: z.string().trim().min(2).max(100),
    currency: z.literal("TND"),
    countryCode: z.literal("TN"),
    lowStockThreshold: z.coerce.number().min(0).max(100000).finite(),
    launchEnabled: z.boolean(),
    comingSoonMessage: z.string().trim().max(300).optional(),
  }).parse(request.body);
  const now = new Date().toISOString();
  const { data: storeSetting, error: storeError } = await supabase.from("Setting").upsert({
    key: "store", value: { brand: input.storeName, currency: input.currency, countryCode: input.countryCode }, updatedAt: now,
  }, { onConflict: "key" }).select("*").single();
  throwDatabaseError(storeError, "Could not update store settings");
  if (!storeSetting) throw new Error("Could not update store settings: no setting was returned.");
  const { data: inventorySetting, error: inventoryError } = await supabase.from("Setting").upsert({
    key: "inventory", value: { lowStockThreshold: input.lowStockThreshold }, updatedAt: now,
  }, { onConflict: "key" }).select("*").single();
  throwDatabaseError(inventoryError, "Could not update inventory settings");
  if (!inventorySetting) throw new Error("Could not update inventory settings: no setting was returned.");
  const { data: launchSetting, error: launchError } = await supabase.from("Setting").upsert({
    key: "launch", value: { enabled: input.launchEnabled, message: input.comingSoonMessage ?? "" }, updatedAt: now,
  }, { onConflict: "key" }).select("*").single();
  throwDatabaseError(launchError, "Could not update launch settings");
  if (!launchSetting) throw new Error("Could not update launch settings: no setting was returned.");
  response.json({ settings: [storeSetting, inventorySetting, launchSetting] });
});

const deliveryZoneSchema = z.object({
  name: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  feeTnd: z.coerce.number().finite().min(0).max(100000),
  isActive: z.boolean().default(false),
  postalCodes: z.array(z.string().trim().min(2).max(20)).max(100).default([]),
});

router.get("/delivery-zones", async (_request, response) => {
  const [{ data: zones, error }, { data: orders, error: orderError }] = await Promise.all([
    supabase.from("DeliveryZone").select("*").order("city").order("name"),
    supabase.from("Order").select("deliveryZoneId"),
  ]);
  throwDatabaseError(error, "Could not load delivery zones");
  throwDatabaseError(orderError, "Could not count delivery zone orders");
  const counts = new Map<string, number>();
  for (const order of orders ?? []) {
    if (order.deliveryZoneId) counts.set(order.deliveryZoneId, (counts.get(order.deliveryZoneId) ?? 0) + 1);
  }
  response.json({
    zones: (zones ?? []).map((zone) => ({
      ...zone, feeTnd: Number(zone.feeTnd), _count: { orders: counts.get(zone.id) ?? 0 },
    })),
  });
});

router.post("/delivery-zones", async (request, response) => {
  const input = deliveryZoneSchema.parse(request.body);
  const now = new Date().toISOString();
  const { data: zone, error } = await supabase.from("DeliveryZone")
    .insert({ id: randomUUID(), ...input, createdAt: now, updatedAt: now }).select("*").single();
  throwDatabaseError(error, "Could not create delivery zone");
  if (!zone) throw new Error("Could not create delivery zone: no zone was returned.");
  response.status(201).json({ zone: { ...zone, feeTnd: Number(zone.feeTnd) } });
});

router.patch("/delivery-zones/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const input = deliveryZoneSchema.partial().parse(request.body);
  const { data: zone, error } = await supabase.from("DeliveryZone").update({
    ...input, updatedAt: new Date().toISOString(),
  }).eq("id", id).select("*").maybeSingle();
  throwDatabaseError(error, "Could not update delivery zone");
  if (!zone) throw new HttpError(404, "DELIVERY_ZONE_NOT_FOUND", "This delivery zone does not exist.");
  response.json({ zone: { ...zone, feeTnd: Number(zone.feeTnd) } });
});

router.delete("/delivery-zones/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { count, error: countError } = await supabase.from("Order")
    .select("id", { count: "exact", head: true }).eq("deliveryZoneId", id);
  throwDatabaseError(countError, "Could not check delivery zone order history");
  if ((count ?? 0) > 0) {
    throw new HttpError(409, "DELIVERY_ZONE_IN_USE", "This delivery zone is used by order history and cannot be deleted.");
  }
  const { data: zone, error } = await supabase.from("DeliveryZone")
    .delete().eq("id", id).select("id").maybeSingle();
  throwDatabaseError(error, "Could not delete delivery zone");
  if (!zone) throw new HttpError(404, "DELIVERY_ZONE_NOT_FOUND", "This delivery zone does not exist.");
  response.status(204).end();
});

export default router;
