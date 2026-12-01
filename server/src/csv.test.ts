import assert from "node:assert/strict";
import test from "node:test";
import { parseCsvRecords } from "./csv.js";

test("parses BOM, quoted commas, and escaped quotes", () => {
  const rows = parseCsvRecords(
    "\uFEFF\"product_name\",\"category\"\r\n\"Miel, local\",\"Épicerie\"\r\n\"Biscuits \"\"maison\"\"\",\"Snacks\"\r\n",
    ["product_name", "category"],
  );
  assert.deepEqual(rows, [
    { product_name: "Miel, local", category: "Épicerie" },
    { product_name: 'Biscuits "maison"', category: "Snacks" },
  ]);
});

test("rejects unexpected columns and malformed quoting", () => {
  assert.throws(
    () => parseCsvRecords('"name","price"\n"Tomate","2"', ["product_name", "price"]),
    /must contain these columns/,
  );
  assert.throws(
    () => parseCsvRecords('"name\nTomate', ["name"]),
    /unterminated quoted field/,
  );
});
