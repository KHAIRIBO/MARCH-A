import assert from "node:assert/strict";
import test from "node:test";
import {
  getVerifiedAvailableQuantity,
  isProductReadyForPublication,
  type ProductPublicationReadiness,
} from "./product-readiness.js";

const readyProduct: ProductPublicationReadiness = {
  hasImage: true,
  imageVerified: true,
  categoryVisible: true,
  categoryVerified: true,
  priceTnd: 2.5,
  priceVerified: true,
  source: "marcha_direct",
  supplierApproved: true,
};

test("requires a verified image, visible verified category, and verified positive price", () => {
  assert.equal(isProductReadyForPublication(readyProduct), true);
  assert.equal(isProductReadyForPublication({ ...readyProduct, hasImage: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, imageVerified: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, categoryVisible: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, categoryVerified: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, priceVerified: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, priceTnd: 0 }), false);
});

test("does not require positive stock to publish; availability is checked separately", () => {
  assert.equal(isProductReadyForPublication(readyProduct), true);
});

test("does not advertise stock until an admin has verified it", () => {
  assert.equal(getVerifiedAvailableQuantity(12, 2, false), 0);
  assert.equal(getVerifiedAvailableQuantity(12, 2, true), 10);
  assert.equal(getVerifiedAvailableQuantity(3, 5, true), 0);
});

test("requires supplier approval for marketplace products", () => {
  assert.equal(isProductReadyForPublication({ ...readyProduct, source: "marketplace", supplierApproved: false }), false);
  assert.equal(isProductReadyForPublication({ ...readyProduct, source: "marketplace", supplierApproved: true }), true);
});
