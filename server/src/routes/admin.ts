import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireAdmin, requireUser } from "../middleware/auth.js";
import { getPromotionStatus, loadPromotions } from "../promotion-pricing.js";
import { parseCsvRecords } from "../csv.js";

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
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  origin: string;
  source: "marcha_direct" | "marketplace";
  supplierId: string | null;
  status: string;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  category?: { id: string; name: string; slug: string } | null;
  supplier?: { id: string; name: string; status: string } | null;
  inventory?: { id: string; quantity: number; reservedQty: number; lowStockAt: number } | null;
  images?: { id: string; url: string; altText: string | null; sortOrder: number }[];
};

const productSelect = "*, category:Category(id,name,slug), supplier:Supplier(id,name,status), inventory:Inventory(id,quantity,reservedQty,lowStockAt), images:ProductImage(id,url,altText,sortOrder)";
const imageUrlSchema = z.union([
  z.string().regex(/^\/uploads\/products\/[a-f0-9-]+\.webp$/i),
  z.string().url().max(2048),
]);
const productCsvHeaders = ["product_name", "category", "price_tnd", "unit", "stock_quantity"];
const productCsvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
}).single("file");

const productInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  sku: z.string().trim().max(100).nullable().optional().transform((value) => value || null),
  description: z.string().trim().min(5).max(10000),
  categoryId: z.string().min(1),
  priceTnd: z.coerce.number().finite().min(0.001).max(10000000),
  unit: z.enum(["kg", "g", "piece", "litre", "pack"]),
  quantity: z.coerce.number().finite().min(0).max(100000000),
  minOrderQty: z.coerce.number().finite().positive().max(100000000),
  lowStockAt: z.coerce.number().finite().min(0).max(100000000).default(5),
  origin: z.string().trim().min(2).max(120),
  source: z.enum(["marcha_direct", "marketplace"]),
  supplierId: z.string().nullable().optional(),
  status: z.enum(["draft", "pending", "published", "archived"]),
  isFeatured: z.boolean().optional(),
  imageUrls: z.array(imageUrlSchema).max(8),
}).superRefine((product, context) => {
  if (product.source === "marketplace" && !product.supplierId) {
    context.addIssue({ code: "custom", path: ["supplierId"], message: "Marketplace products require an approved supplier." });
  }
  if (product.status === "published" && product.imageUrls.length === 0) {
    context.addIssue({ code: "custom", path: ["imageUrls"], message: "Published products need at least one product image." });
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

async function validateProductRelations(input: z.infer<typeof productInputSchema>, current?: ProductRow) {
  const { data: category, error: categoryError } = await supabase.from("Category")
    .select("id").eq("id", input.categoryId).maybeSingle();
  throwDatabaseError(categoryError, "Could not validate product category");
  if (!category) throw new HttpError(400, "INVALID_CATEGORY", "Select an existing product category.");

  if (input.source === "marketplace") {
    const { data: supplier, error: supplierError } = input.supplierId
      ? await supabase.from("Supplier").select("status").eq("id", input.supplierId).maybeSingle()
      : { data: null, error: null };
    throwDatabaseError(supplierError, "Could not validate product supplier");
    if (!supplier || supplier.status !== "approved") {
      throw new HttpError(409, "SUPPLIER_NOT_APPROVED", "Marketplace listings require an approved supplier.");
    }
  }

  if (current?.status === "published" && input.status === "published" && input.imageUrls.length === 0) {
    throw new HttpError(400, "PRODUCT_IMAGE_REQUIRED", "Published products need at least one product image.");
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
      supabase.from("Payment").select("amountTnd").eq("status", "paid"),
      supabase.from("Payment").select("amountTnd,createdAt").eq("status", "paid").gte("createdAt", sevenDaysAgo.toISOString()),
      supabase.from("Order").select("id,orderNumber,status,totalTnd,createdAt,user:User(firstName,lastName,email)")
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

  const paymentTotal = (paidTotal.data ?? []).reduce((sum, payment) => sum + Number(payment.amountTnd), 0);
  const revenueByDay = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(sevenDaysAgo);
    date.setDate(date.getDate() + index);
    const key = date.toISOString().slice(0, 10);
    const amountTnd = (paidPayments.data ?? [])
      .filter((payment) => String(payment.createdAt).slice(0, 10) === key)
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
      revenueTnd: paymentTotal,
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

router.get("/products", async (request, response) => {
  const query = z.object({
    search: z.string().trim().max(120).optional(),
    categoryId: z.string().optional(),
    status: z.enum(["draft", "pending", "published", "archived"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(500).default(50),
    sortBy: z.enum(["name", "price", "createdAt", "updatedAt"]).default("updatedAt"),
    sortDirection: z.enum(["asc", "desc"]).default("desc"),
  }).parse(request.query);
  let productQuery =   supabase.from("Product").select(productSelect)
    .order(query.sortBy === "price" ? "priceTnd" : query.sortBy, { ascending: query.sortDirection === "asc" }).order("id", { ascending: false });
  if (query.categoryId) productQuery = productQuery.eq("categoryId", query.categoryId);
  if (query.status) productQuery = productQuery.eq("status", query.status);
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
  const total = products.length;
  const start = (query.page - 1) * query.pageSize;
  response.json({
    products: products.slice(start, start + query.pageSize).map(mapProduct),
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
      ? "Import CSV. Stock physique MARCHÉO non renseigné; quantité vendable fixée à 0, sans prétendre à un comptage. Origine et image produit à confirmer avant publication."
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
    unit: input.unit,
    minOrderQty: input.minOrderQty,
    origin: input.origin,
    source: input.source,
    supplierId: input.supplierId || null,
    status: input.status,
    isFeatured: input.isFeatured ?? false,
    createdAt: now,
    updatedAt: now,
  }).select(productSelect).single();
  throwSkuError(productError, "Could not create product");
  if (!created) throw new Error("Could not create product: no product was returned.");

  if (input.imageUrls.length) {
    const { error } = await supabase.from("ProductImage").insert(input.imageUrls.map((url, sortOrder) => ({
      id: randomUUID(), productId: id, url, altText: input.name, sortOrder,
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
  await validateProductRelations(input, current as ProductRow);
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
    unit: input.unit,
    minOrderQty: input.minOrderQty,
    origin: input.origin,
    source: input.source,
    supplierId: input.supplierId || null,
    status: input.status,
    ...(input.isFeatured === undefined ? {} : { isFeatured: input.isFeatured }),
    updatedAt: now,
  }).eq("id", id).select(productSelect).single();
  throwSkuError(updateError, "Could not update product");
  if (!updated) throw new Error("Could not update product: no product was returned.");

  const { error: deleteImagesError } = await supabase.from("ProductImage").delete().eq("productId", id);
  throwDatabaseError(deleteImagesError, "Could not replace product images");
  if (input.imageUrls.length) {
    const { error } = await supabase.from("ProductImage").insert(input.imageUrls.map((url, sortOrder) => ({
      id: randomUUID(), productId: id, url, altText: input.name, sortOrder,
    })));
    throwDatabaseError(error, "Could not replace product images");
  }
  const { error: updateInventoryError } = await supabase.from("Inventory").update({
    quantity: input.quantity, lowStockAt: input.lowStockAt, updatedAt: now,
  }).eq("id", inventory.id);
  throwDatabaseError(updateInventoryError, "Could not update product inventory");
  if (quantityDelta !== 0) {
    const { error } = await supabase.from("InventoryMovement").insert({
      id: randomUUID(), inventoryId: inventory.id, type: "adjustment", quantityDelta,
      reservedDelta: 0, note: "Product form stock update",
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
  const { data: product, error: productError } = await supabase.from("Product")
    .select("id").eq("id", id).maybeSingle();
  throwDatabaseError(productError, "Could not load product");
  if (!product) throw new HttpError(404, "PRODUCT_NOT_FOUND", "This product does not exist.");
  const { error } = await supabase.from("Product").delete().eq("id", id);
  throwDatabaseError(error, "Could not delete product");
  response.status(204).end();
});

router.post("/products/bulk", async (request, response) => {
  const input = z.object({
    ids: z.array(z.string().min(1)).min(1).max(100),
    status: z.enum(["draft", "pending", "published", "archived"]),
  }).parse(request.body);
  if (input.status === "published") {
    const { data, error } = await supabase.from("Product")
      .select("id,source,images:ProductImage(id),supplier:Supplier(status)").in("id", input.ids);
    throwDatabaseError(error, "Could not validate selected products");
    const products = (data ?? []) as unknown as {
      id: string; source: string;
      images: { id: string }[] | null;
      supplier: { status: string } | null;
    }[];
    if (products.length !== new Set(input.ids).size) {
      throw new HttpError(404, "PRODUCT_NOT_FOUND", "One or more selected products do not exist.");
    }
    if (products.some((product) =>
      !product.images?.length || (product.source === "marketplace" && product.supplier?.status !== "approved"),
    )) {
      throw new HttpError(409, "PRODUCT_NOT_READY", "Every product needs an image and marketplace products need an approved supplier before publishing.");
    }
  }
  const { data, error } = await supabase.from("Product").update({
    status: input.status, updatedAt: new Date().toISOString(),
  }).in("id", input.ids).select("id");
  throwDatabaseError(error, "Could not update product statuses");
  response.json({ updated: data?.length ?? 0 });
});

router.post("/uploads", upload.array("images", 8), async (request, response) => {
  const files = request.files as Express.Multer.File[] | undefined;
  if (!files?.length) throw new HttpError(400, "IMAGES_REQUIRED", "Select at least one JPG, PNG, or WebP image.");
  const kind = z.enum(["products", "categories", "promotions"]).default("products").parse(request.body.kind);
  const storage = supabase.storage.from(imageBucket);
  const converted = await Promise.all(files.map(async (file) => {
    try {
      const image = sharp(file.buffer, { limitInputPixels: 40000000, failOn: "error" });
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
  }));
  const uploadedPaths: string[] = [];
  try {
    for (const image of converted) {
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
  response.status(201).json({
    images: uploadedPaths.map((objectPath, sortOrder) => ({
      url: storage.getPublicUrl(objectPath).data.publicUrl,
      sortOrder,
    })),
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
  const { data: category, error } = await supabase.from("Category").insert({
    id: randomUUID(), ...input, slug: input.slug ?? `${slugify(input.name)}-${randomUUID().slice(0, 6)}`,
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
    .select("*, product:Product(id,name,unit)").eq("productId", productId).maybeSingle();
  throwDatabaseError(inventoryError, "Could not load inventory");
  if (!inventory) throw new HttpError(404, "INVENTORY_NOT_FOUND", "Inventory for this product was not found.");
  if (input.quantity < Number(inventory.reservedQty)) {
    throw new HttpError(409, "STOCK_RESERVED", "Available stock cannot be reduced below quantities reserved for orders.");
  }
  const quantityDelta = input.quantity - Number(inventory.quantity);
  const { data: updated, error: updateError } = await supabase.from("Inventory").update({
    quantity: input.quantity,
    ...(input.lowStockAt === undefined ? {} : { lowStockAt: input.lowStockAt }),
    updatedAt: new Date().toISOString(),
  }).eq("id", inventory.id).select("*, product:Product(id,name,unit)").single();
  throwDatabaseError(updateError, "Could not update inventory");
  if (!updated) throw new Error("Could not update inventory: no inventory was returned.");
  if (quantityDelta !== 0) {
    const { error } = await supabase.from("InventoryMovement").insert({
      id: randomUUID(), inventoryId: inventory.id, type: "adjustment", quantityDelta,
      reservedDelta: 0, note: input.note || "Inventory adjustment",
    });
    throwDatabaseError(error, "Could not record inventory movement");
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
    .select("*, user:User(id,firstName,lastName,email,phone), address:Address(*), items:OrderItem(*), payments:Payment(*)")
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
  const { data: order, error: updateError } = await supabase.rpc("transition_order_status", {
    p_order_id: id,
    p_new_status: status,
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
  response.json({ order });
});

router.get("/customers", async (request, response) => {
  const search = z.string().trim().max(120).optional().parse(request.query.search);
  const [{ data: assignments, error: assignmentError }, { data: roles, error: roleError }] = await Promise.all([
    supabase.from("UserRole").select("userId,roleId"),
    supabase.from("Role").select("id").eq("name", "customer").maybeSingle(),
  ]);
  throwDatabaseError(assignmentError, "Could not load user role assignments");
  throwDatabaseError(roleError, "Could not load customer role");
  const customerRoleId = roles?.id;
  const customerIds = (assignments ?? [])
    .filter((assignment) => assignment.roleId === customerRoleId)
    .map((assignment) => assignment.userId);
  if (!customerIds.length) {
    response.json({ customers: [] });
    return;
  }
  const { data: users, error } = await supabase.from("User")
    .select("id,email,firstName,lastName,phone,isActive,createdAt")
    .in("id", customerIds).order("createdAt", { ascending: false }).limit(100);
  throwDatabaseError(error, "Could not load customers");
  const matchingUsers = (users ?? []).filter((user) => !search ||
    [user.email, user.firstName, user.lastName].some((value) => value?.toLocaleLowerCase().includes(search.toLocaleLowerCase())),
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
      ...user, _count: { orders: orderCounts.get(user.id) ?? 0 },
    })),
  });
});

router.patch("/customers/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { isActive } = z.object({ isActive: z.boolean() }).parse(request.body);
  const { data: customer, error } = await supabase.from("User").update({
    isActive, updatedAt: new Date().toISOString(),
  }).eq("id", id).select("id,email,isActive").maybeSingle();
  throwDatabaseError(error, "Could not update customer");
  if (!customer) throw new HttpError(404, "CUSTOMER_NOT_FOUND", "This customer does not exist.");
  response.json({ customer });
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
  response.json({ settings: [storeSetting, inventorySetting] });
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
  const { data: zone, error } = await supabase.from("DeliveryZone")
    .insert({ id: randomUUID(), ...input }).select("*").single();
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
