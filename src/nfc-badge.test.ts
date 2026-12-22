import assert from "node:assert/strict";
import test from "node:test";
import { nfcBadgeMode } from "./nfc-badge.ts";

const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_7_10 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
const ipadDesktopMode = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

test("Chrome on Android writes the badge itself", () => {
  assert.equal(nfcBadgeMode({ hasWebNfc: true, userAgent: "Mozilla/5.0 (Linux; Android 13; SM-A326B) Chrome/131.0 Mobile", maxTouchPoints: 5 }), "write");
});

test("an iPhone or iPad gets the steps to write a sticker with an NFC app", () => {
  assert.equal(nfcBadgeMode({ hasWebNfc: false, userAgent: iphone, maxTouchPoints: 5 }), "ios");
  assert.equal(nfcBadgeMode({ hasWebNfc: false, userAgent: ipadDesktopMode, maxTouchPoints: 5 }), "ios");
});

test("other browsers get the link to write with any NFC app", () => {
  assert.equal(nfcBadgeMode({ hasWebNfc: false, userAgent: ipadDesktopMode, maxTouchPoints: 0 }), "manual");
  assert.equal(nfcBadgeMode({ hasWebNfc: false, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0", maxTouchPoints: 0 }), "manual");
});
