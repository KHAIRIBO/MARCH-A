import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { supabase } from "./database.js";

type CsvRecord = Record<string, string>;

const productHeaders = ["product_name", "category", "price_tnd", "unit", "stock_quantity"];
const sourceHeaders = [
  "product_name",
  "retailer",
  "sku",
  "price_tnd",
  "regular_price_tnd",
  "retailer_stock_status",
  "stock_quantity_status",
  "checked_at",
  "source_url",
];

function parseCsv(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (character === "\r" && input[index + 1] === "\n") index += 1;
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readRecords(text: string, expectedHeaders: string[], fileName: string): CsvRecord[] {
  const [headers, ...rows] = parseCsv(text);
  if (!headers || headers.join("\u0000") !== expectedHeaders.join("\u0000")) {
    throw new Error(`${fileName} has unexpected columns.`);
  }
  return rows.map((row, index) => {
    if (row.length !== headers.length) {
      throw new Error(`${fileName} row ${index + 2} has ${row.length} columns; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, column) => [header, row[column]]));
  });
}

function slugify(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "product";
}

function productUnit(value: string): "kg" | "g" | "piece" | "pack" {
  const normalized = value.trim().toLocaleLowerCase("fr");
  if (normalized === "kg") return "kg";
  if (normalized === "g") return "g";
  if (["paquet", "boîte", "sachet", "lot"].includes(normalized)) return "pack";
  return "piece";
}

async function seedProducts(): Promise<void> {
  const [productText, sourceText] = await Promise.all([
    readFile(resolve(process.cwd(), "data/tunisia_products.csv"), "utf8"),
    readFile(resolve(process.cwd(), "data/tunisia_products_sources.csv"), "utf8"),
  ]);
  const products = readRecords(productText, productHeaders, "tunisia_products.csv");
  const sources = readRecords(sourceText, sourceHeaders, "tunisia_products_sources.csv");
  if (products.length === 0 || products.length !== sources.length) {
    throw new Error("Product and source CSV files must contain the same non-zero number of rows.");
  }

  const sourcesByName = new Map<string, CsvRecord>();
  for (const source of sources) {
    if (!source.product_name || !source.sku || !source.source_url || sourcesByName.has(source.product_name)) {
      throw new Error(`Invalid or duplicate source record for "${source.product_name}".`);
    }
    if (!/^https:\/\/www\.carrefour\.tn\//.test(source.source_url)) {
      throw new Error(`Unexpected source URL for SKU ${source.sku}.`);
    }
    sourcesByName.set(source.product_name, source);
  }

  const [{ data: categories, error: categoryError }, { data: existingProducts, error: productError }] =
    await Promise.all([
      supabase.from("Category").select("id,name,parentId"),
      supabase.from("Product").select("id,sku"),
    ]);
  if (categoryError) throw new Error(`Could not load categories: ${categoryError.message}`);
  if (productError) throw new Error(`Could not load existing products: ${productError.message}`);

  const categoryIds = new Map(
    (categories ?? [])
      .filter((category) => !category.parentId)
      .map((category) => [category.name, category.id]),
  );
  const existingSkus = new Set(
    (existingProducts ?? []).map((product) => product.sku).filter((sku): sku is string => Boolean(sku)),
  );
  const seenSkus = new Set<string>();

  const prepared = products.map((product) => {
    const source = sourcesByName.get(product.product_name);
    const price = Number(product.price_tnd);
    const quantity = product.stock_quantity.trim() === "" ? 0 : Number(product.stock_quantity);
    const categoryId = categoryIds.get(product.category);
    if (!source || seenSkus.has(source.sku)) {
      throw new Error(`Missing or duplicate product source for "${product.product_name}".`);
    }
    if (!categoryId) throw new Error(`No top-level database category matches "${product.category}".`);
    if (!Number.isFinite(price) || price <= 0) throw new Error(`Invalid TND price for "${product.product_name}".`);
    if (Number(source.price_tnd) !== price) {
      throw new Error(`Product and source prices do not match for "${product.product_name}".`);
    }
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new Error(`Invalid stock quantity for "${product.product_name}".`);
    }
    seenSkus.add(source.sku);
    return { product, source, price, quantity, categoryId };
  });

  const toImport = prepared.filter((entry) => !existingSkus.has(entry.source.sku));
  const apply = process.argv.includes("--apply");
  if (!apply) {
    console.info(JSON.stringify({
      mode: "dry-run",
      productsInFile: prepared.length,
      alreadyPresent: prepared.length - toImport.length,
      readyToImport: toImport.length,
      stockUnverified: toImport.filter((entry) => entry.product.stock_quantity.trim() === "").length,
      productImagesUploaded: 0,
    }, null, 2));
    return;
  }

  let imported = 0;
  let skipped = 0;
  let stockUnverified = 0;
  for (const entry of prepared) {
    if (existingSkus.has(entry.source.sku)) {
      skipped += 1;
      continue;
    }

    const id = randomUUID();
    const missingStock = entry.product.stock_quantity.trim() === "";
    const now = new Date().toISOString();
    const description = [
      `Prix de référence Carrefour Tunisie relevé le ${entry.source.checked_at}.`,
      `Source: ${entry.source.source_url}`,
      missingStock
        ? "Stock physique MARCHÉO non renseigné. La quantité enregistrée à 0 signifie qu’aucun stock vendable n’a été saisi; elle ne représente pas un comptage physique."
        : "Stock saisi depuis le fichier MARCHÉO; vérifier avant publication.",
      "Origine détaillée et image produit à confirmer avant publication.",
    ].join(" ");

    const { error: insertProductError } = await supabase.from("Product").insert({
      id,
      name: entry.product.product_name,
      sku: entry.source.sku,
      slug: `${slugify(entry.product.product_name)}-${entry.source.sku}`,
      description,
      categoryId: entry.categoryId,
      priceTnd: entry.price,
      unit: productUnit(entry.product.unit),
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
      if (insertProductError.code === "23505" && insertProductError.message.toLocaleLowerCase().includes("sku")) {
        skipped += 1;
        existingSkus.add(entry.source.sku);
        continue;
      }
      throw new Error(`Could not import SKU ${entry.source.sku}: ${insertProductError.message}`);
    }

    const inventoryId = randomUUID();
    const { error: insertInventoryError } = await supabase.from("Inventory").insert({
      id: inventoryId,
      productId: id,
      quantity: entry.quantity,
      reservedQty: 0,
      lowStockAt: 5,
      createdAt: now,
      updatedAt: now,
    });
    if (insertInventoryError) {
      const { error: rollbackError } = await supabase.from("Product").delete().eq("id", id);
      if (rollbackError) {
        throw new Error(
          `Inventory insert failed for SKU ${entry.source.sku}, and product rollback failed: ${rollbackError.message}`,
        );
      }
      throw new Error(`Could not create inventory for SKU ${entry.source.sku}: ${insertInventoryError.message}`);
    }

    imported += 1;
    if (missingStock) stockUnverified += 1;
  }

  console.info(JSON.stringify({
    mode: "apply",
    imported,
    skippedExistingSkus: skipped,
    stockUnverified,
    savedAsDrafts: imported,
    productImagesUploaded: 0,
    note: "Draft products are not publicly visible or orderable. Add verified stock, origin, and licensed product images before publishing.",
  }, null, 2));
}

seedProducts().catch((error: unknown) => {
  console.error("Product import failed:", error);
  process.exitCode = 1;
});
