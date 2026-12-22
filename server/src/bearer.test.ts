import assert from "node:assert/strict";
import test from "node:test";
import { readBearerToken } from "./bearer.js";

test("reads a bearer token from the Authorization header", () => {
  assert.equal(readBearerToken("Bearer abc.def-ghi_jkl012345678"), "abc.def-ghi_jkl012345678");
  assert.equal(readBearerToken("bearer abc.def-ghi_jkl012345678"), "abc.def-ghi_jkl012345678");
});

test("ignores missing, short or other authorization schemes", () => {
  for (const header of [undefined, "", "Bearer ", "bearer x", "Basic abc.def-ghi_jkl012345678", "Bearer abc def ghi jkl 012345678", "Bearer <script>alert(1)</script>xx"]) {
    assert.equal(readBearerToken(header), null, `should ignore ${String(header)}`);
  }
});
