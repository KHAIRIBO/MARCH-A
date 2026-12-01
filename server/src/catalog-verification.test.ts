import assert from "node:assert/strict";
import test from "node:test";
import { parseCarrefourPriceResponse } from "./catalog-verification.js";

const response = {
  data: {
    products: {
      items: [{
        sku: "6191466400023",
        name: "Eau minérale DENYA",
        url_key: "eau-minerale-denya-6191466400023",
        price_range: { minimum_price: { final_price: { value: 0.46, currency: "TND" } } },
      }],
    },
  },
};

test("parses exact-SKU Carrefour prices and builds the official product URL", () => {
  assert.deepEqual(parseCarrefourPriceResponse(response, ["6191466400023"]), [{
    sku: "6191466400023",
    name: "Eau minérale DENYA",
    url: "https://www.carrefour.tn/eau-minerale-denya-6191466400023.html",
    priceTnd: 0.46,
  }]);
});

test("rejects non-TND prices and GraphQL errors", () => {
  const invalidCurrency = structuredClone(response);
  invalidCurrency.data.products.items[0].price_range.minimum_price.final_price.currency = "EUR";
  assert.throws(() => parseCarrefourPriceResponse(invalidCurrency, ["6191466400023"]), /invalid TND price/);
  assert.throws(() => parseCarrefourPriceResponse({ errors: [{ message: "Unavailable" }] }, []), /lookup failed/);
});
