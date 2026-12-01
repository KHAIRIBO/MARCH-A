import assert from "node:assert/strict";
import test from "node:test";
import { isProductReadyForPublication, type ProductPublicationReadiness } from "./product-readiness.js";

const readyProduct: ProductPublicationReadiness = {
  hasImage: true,
  categoryVisible: true,
  priceTnd: 2.5,
  stockVerified: true,
  quantity: 5,
  reservedQty: 1,
  source: "marcha_direct",
  supplierApproved: true,
};

test("requires a real image, visible category, verified positive available stock, and valid price", () => {
  assert.equal(isProductReadyForPublication(readyProduct), true);
  assert.equal(isProductReadyForPublication({ ...readyProduct, hasImage: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, stockVerified: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, quantity: 1, reservedQty: 1 }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, priceTnd: 0 }), false);
});

test("requires supplier approval for marketplace products", () => {
  assert.equal(isProductReadyForPublication({ ...readyProduct, source: "marketplace", supplierApproved: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, source: "marketplace", supplierApproved: true }), true);
});
