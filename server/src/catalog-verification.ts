import { z } from "zod";

const carrefourResponseSchema = z.object({
  errors: z.array(z.object({ message: z.string() })).optional(),
  data: z.object({
    products: z.object({
      items: z.array(z.object({
        sku: z.string(),
        name: z.string(),
        url_key: z.string().nullable().optional(),
        price_range: z.object({
          minimum_price: z.object({
            final_price: z.object({
              value: z.number(),
              currency: z.string(),
            }),
          }),
        }),
      })).nullable(),
    }).nullable(),
  }).optional(),
});

export type CarrefourProductPrice = {
  sku: string;
  name: string;
  url: string | null;
  priceTnd: number;
};

export function parseCarrefourPriceResponse(payload: unknown, requestedSkus: string[]): CarrefourProductPrice[] {
  const parsed = carrefourResponseSchema.parse(payload);
  if (parsed.errors?.length) {
    throw new Error(`Carrefour price lookup failed: ${parsed.errors[0].message}`);
  }
  const items = parsed.data?.products?.items;
  if (!items) throw new Error("Carrefour price lookup returned no product data.");
  const requested = new Set(requestedSkus);
  return items.flatMap((item) => {
    if (!requested.has(item.sku)) return [];
    if (item.price_range.minimum_price.final_price.currency !== "TND" ||
        !Number.isFinite(item.price_range.minimum_price.final_price.value) ||
        item.price_range.minimum_price.final_price.value <= 0) {
      throw new Error(`Carrefour returned an invalid TND price for SKU ${item.sku}.`);
    }
    return [{
      sku: item.sku,
      name: item.name,
      url: item.url_key ? `https://www.carrefour.tn/${item.url_key}.html` : null,
      priceTnd: item.price_range.minimum_price.final_price.value,
    }];
  });
}

export async function fetchCarrefourPrices(skus: string[]): Promise<Map<string, CarrefourProductPrice>> {
  const prices = new Map<string, CarrefourProductPrice>();
  const uniqueSkus = [...new Set(skus)];
  for (let offset = 0; offset < uniqueSkus.length; offset += 20) {
    const batch = uniqueSkus.slice(offset, offset + 20);
    const skuList = batch.map((sku) => JSON.stringify(sku)).join(",");
    const query = `query { products(filter: { sku: { in: [${skuList}] } }, pageSize: 100) { items { sku name url_key price_range { minimum_price { final_price { value currency } } } } } }`;
    const response = await fetch("https://www.carrefour.tn/graphql", {
      method: "POST",
      headers: { "content-type": "application/json", store: "default" },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Carrefour price lookup failed with HTTP ${response.status}.`);
    const matches = parseCarrefourPriceResponse(await response.json(), batch);
    for (const match of matches) prices.set(match.sku, match);
  }
  return prices;
}
