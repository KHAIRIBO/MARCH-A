import assert from "node:assert/strict";
import test from "node:test";
import { generateRechargeCode, hashRechargeCode, isWellFormedRechargeCode, normalizeRechargeCode } from "./wallet.js";

test("generated recharge codes are well formed and readable", () => {
  for (let index = 0; index < 200; index += 1) {
    const code = generateRechargeCode();
    assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(isWellFormedRechargeCode(code), true);
  }
});

test("generated recharge codes do not repeat", () => {
  const codes = new Set(Array.from({ length: 5000 }, () => generateRechargeCode()));
  assert.equal(codes.size, 5000);
});

test("codes typed with spaces, dashes or lowercase match the original", () => {
  const code = "K7QM-4XZP-9HTA";
  assert.equal(normalizeRechargeCode(" k7qm 4xzp-9hta "), "K7QM4XZP9HTA");
  assert.equal(hashRechargeCode("k7qm4xzp9hta"), hashRechargeCode(code));
  assert.notEqual(hashRechargeCode("K7QM-4XZP-9HTB"), hashRechargeCode(code));
});

test("codes with the wrong length or ambiguous letters are rejected", () => {
  assert.equal(isWellFormedRechargeCode("K7QM-4XZP"), false);
  assert.equal(isWellFormedRechargeCode("K7QM-4XZP-9HT0"), false);
  assert.equal(isWellFormedRechargeCode("K7QM-4XZP-9HTI"), false);
});
