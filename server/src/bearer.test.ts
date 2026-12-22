import assert from "node:assert/strict";
import test from "node:test";
import { isTemporaryAuthFailure, readBearerToken } from "./bearer.js";

test("reads a bearer token from the Authorization header", () => {
  assert.equal(readBearerToken("Bearer abc.def-ghi_jkl012345678"), "abc.def-ghi_jkl012345678");
  assert.equal(readBearerToken("bearer abc.def-ghi_jkl012345678"), "abc.def-ghi_jkl012345678");
});

test("ignores missing, short or other authorization schemes", () => {
  for (const header of [undefined, "", "Bearer ", "bearer x", "Basic abc.def-ghi_jkl012345678", "Bearer abc def ghi jkl 012345678", "Bearer <script>alert(1)</script>xx"]) {
    assert.equal(readBearerToken(header), null, `should ignore ${String(header)}`);
  }
});

test("a Supabase outage while refreshing is temporary, not an invalid session", () => {
  // auth-js reports network failures (AuthRetryableFetchError) with status 0.
  for (const status of [undefined, 0, 429, 500, 502, 503]) assert.equal(isTemporaryAuthFailure(status), true, `status ${String(status)}`);
  for (const status of [400, 401, 403, 404]) assert.equal(isTemporaryAuthFailure(status), false, `status ${status}`);
});
