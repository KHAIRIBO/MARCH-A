import assert from "node:assert/strict";
import test from "node:test";
import type { PromotionRecord } from "./promotion-pricing.js";

process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_AUTH_KEY = "test-publishable-key";
process.env.SUPABASE_SECRET_KEY = "test-service-key";

const { priceWithPromotion } = await import("./promotion-pricing.js");

const now = new Date("2026-01-15T12:00:00.000Z");
const product = { id: "product-1", categoryId: "category-1", priceTnd: 100 };

function promotion(overrides: Partial<PromotionRecord> = {}) {
  return {
    id: "promotion-1",
    title: "Test campaign",
    discountType: "percentage" as const,
    discountValue: 10,
    startAt: "2026-01-01T00:00:00.000Z",
    endAt: "2026-02-01T00:00:00.000Z",
    isActive: true,
    isFeatured: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    productIds: [product.id],
    categoryIds: [],
    ...overrides,
  };
}

test("chooses one best eligible promotion instead of stacking discounts", () => {
  const result = priceWithPromotion(product, [
    promotion({ id: "percentage", discountType: "percentage", discountValue: 10, isFeatured: true }),
    promotion({ id: "fixed", discountType: "fixed", discountValue: 15 }),
  ], now);

  assert.equal(result.priceTnd, 85);
  assert.equal(result.discountTnd, 15);
  assert.equal(result.promotion?.id, "fixed");
});

test("excludes inactive, scheduled, and expired campaigns", () => {
  const result = priceWithPromotion(product, [
    promotion({ id: "inactive", isActive: false, discountValue: 30 }),
    promotion({ id: "scheduled", startAt: "2026-01-15T12:00:01.000Z", discountValue: 25 }),
    promotion({ id: "expired", endAt: "2026-01-15T12:00:00.000Z", discountValue: 20 }),
  ], now);

  assert.equal(result.priceTnd, product.priceTnd);
  assert.equal(result.promotion, null);
});

test("rounds percentage prices to millimes like the checkout SQL", () => {
  const result = priceWithPromotion(
    { ...product, priceTnd: 1.005 },
    [promotion({ discountValue: 10 })],
    now,
  );

  assert.equal(result.priceTnd, 0.905);
  assert.equal(result.discountTnd, 0.1);
});

test("does not apply discounts that would make a product free", () => {
  const result = priceWithPromotion(
    { ...product, priceTnd: 10 },
    [promotion({ discountType: "fixed", discountValue: 10 })],
    now,
  );

  assert.equal(result.priceTnd, 10);
  assert.equal(result.promotion, null);
});

test("applies a parent-category promotion to products in its subcategories", () => {
  const result = priceWithPromotion(
    { ...product, categoryId: "subcategory-1", parentCategoryId: "category-1" },
    [promotion({ productIds: [], categoryIds: ["category-1"] })],
    now,
  );

  assert.equal(result.priceTnd, 90);
  assert.equal(result.promotion?.id, "promotion-1");
});
