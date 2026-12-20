import { supabase } from "./database.js";
import { HttpError } from "./http.js";

/** A product as the shop till sees it. The price always comes from the database. */
export type ShopProduct = {
  id: string;
  name: string;
  unit: string;
  sku: string | null;
  priceTnd: number;
  originalPriceTnd: number;
  promotionTitle: string | null;
  imageUrl: string | null;
  availableQty: number | null;
};

export type ShopLine = { productId: string; name: string; unit: string; quantity: number; unitPriceTnd: number; lineTotalTnd: number };

const productColumns = "id,name,unit,sku,priceTnd,status,images:ProductImage(url,sortOrder),inventory:Inventory(quantity,reservedQty)";

/**
 * Reads what a product label holds. Labels carry a link to the product page
 * (…/produits/<id>); a SKU or a bare product id typed or scanned also works.
 * Prices printed on labels are never trusted.
 */
export function parseProductCode(raw: string): { id?: string; sku?: string } {
  const code = raw.trim();
  const fromLink = code.match(/\/produits\/([A-Za-z0-9_-]{1,100})(?:[/?#]|$)/);
  if (fromLink) return { id: decodeURIComponent(fromLink[1]) };
  const prefixed = code.match(/^MARCHA:P:([A-Za-z0-9_-]{1,100})$/i);
  if (prefixed) return { id: prefixed[1] };
  if (/^[A-Za-z0-9_.-]{1,100}$/.test(code)) return { id: code, sku: code };
  return {};
}

async function effectivePrice(productId: string, basePrice: number) {
  const { data, error } = await supabase.rpc("get_product_effective_price", { p_product_id: productId });
  if (error) throw new Error(`Could not price product: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as { price_tnd?: number; promotion_title?: string | null } | undefined;
  return {
    priceTnd: row?.price_tnd !== undefined && row?.price_tnd !== null ? Number(row.price_tnd) : basePrice,
    promotionTitle: row?.promotion_title ?? null,
  };
}

async function toShopProduct(row: Record<string, any>): Promise<ShopProduct> {
  const base = Number(row.priceTnd);
  const price = await effectivePrice(row.id, base);
  const inventory = Array.isArray(row.inventory) ? row.inventory[0] : row.inventory;
  const images = [...(row.images ?? [])].sort((a: { sortOrder: number }, b: { sortOrder: number }) => a.sortOrder - b.sortOrder);
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    sku: row.sku ?? null,
    priceTnd: Number(price.priceTnd.toFixed(3)),
    originalPriceTnd: base,
    promotionTitle: price.promotionTitle,
    imageUrl: images[0]?.url ?? null,
    availableQty: inventory ? Number(inventory.quantity) - Number(inventory.reservedQty) : null,
  };
}

export async function findShopProduct(code: string): Promise<ShopProduct | null> {
  const { id, sku } = parseProductCode(code);
  if (!id && !sku) return null;
  if (id) {
    const { data, error } = await supabase.from("Product").select(productColumns).eq("id", id).eq("status", "published").maybeSingle();
    if (error) throw new Error(`Could not find product: ${error.message}`);
    if (data) return toShopProduct(data);
  }
  if (sku) {
    const { data, error } = await supabase.from("Product").select(productColumns).ilike("sku", sku).eq("status", "published").limit(1);
    if (error) throw new Error(`Could not find product: ${error.message}`);
    if (data?.[0]) return toShopProduct(data[0]);
  }
  return null;
}

export async function searchShopProducts(query: string): Promise<ShopProduct[]> {
  const term = query.trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (term.length < 2) return [];
  const { data, error } = await supabase.from("Product").select(productColumns)
    .eq("status", "published").ilike("name", `%${term}%`).order("name").limit(8);
  if (error) throw new Error(`Could not search products: ${error.message}`);
  return Promise.all((data ?? []).map(toShopProduct));
}

/** Prices a cart on the server. Returns the lines and the total to charge. */
export async function priceShopCart(items: { productId: string; quantity: number }[]) {
  const merged = new Map<string, number>();
  for (const item of items) merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  const ids = [...merged.keys()];
  const { data, error } = await supabase.from("Product").select(productColumns).in("id", ids).eq("status", "published");
  if (error) throw new Error(`Could not load products: ${error.message}`);
  const found = new Map((data ?? []).map((row) => [row.id as string, row]));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw new HttpError(409, "PRODUCT_UNAVAILABLE", "A scanned product is no longer for sale. Remove it and scan again.");
  const lines: ShopLine[] = await Promise.all(ids.map(async (id) => {
    const product = await toShopProduct(found.get(id) as Record<string, any>);
    const quantity = Number((merged.get(id) as number).toFixed(3));
    return {
      productId: id,
      name: product.name,
      unit: product.unit,
      quantity,
      unitPriceTnd: product.priceTnd,
      lineTotalTnd: Number((product.priceTnd * quantity).toFixed(3)),
    };
  }));
  const totalTnd = Number(lines.reduce((sum, line) => sum + line.lineTotalTnd, 0).toFixed(3));
  return { lines, totalTnd };
}

/** Takes a paid shop sale out of stock, once. Never blocks the payment if it fails. */
export async function applyShopSaleStock(requestId: string) {
  const { error } = await supabase.rpc("apply_shop_sale_stock", { p_request_id: requestId });
  if (error && error.code !== "PGRST202") console.error(JSON.stringify({ event: "shop_stock_failed", requestId, code: error.code }));
}
