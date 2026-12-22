import assert from "node:assert/strict";
import test from "node:test";
import { appDownloads, isAppleMobile, megabytes } from "./app-download.ts";

const apk = (abi: string, sizeBytes = 27880172) => ({ url: `https://files.example/releases/marcha-wallet-4-${abi}.apk`, sha256: "a".repeat(64), sizeBytes });

test("the main download is the 64-bit APK, with the 32-bit one as a second link", () => {
  const result = appDownloads({ versionCode: 4, versionName: "1.2.0", apks: { "arm64-v8a": apk("arm64-v8a"), "armeabi-v7a": apk("armeabi-v7a", 26520362) } });
  assert.equal(result?.versionName, "1.2.0");
  assert.equal(result?.main.url, "https://files.example/releases/marcha-wallet-4-arm64-v8a.apk");
  assert.equal(result?.legacy?.url, "https://files.example/releases/marcha-wallet-4-armeabi-v7a.apk");
});

test("with only the 32-bit APK, it is the main download and there is no second link", () => {
  const result = appDownloads({ versionCode: 4, versionName: "1.2.0", apks: { "armeabi-v7a": apk("armeabi-v7a") } });
  assert.equal(result?.main.url, "https://files.example/releases/marcha-wallet-4-armeabi-v7a.apk");
  assert.equal(result?.legacy, null);
});

test("nothing to download without a known APK on an https link", () => {
  assert.equal(appDownloads({ versionCode: 4, versionName: "1.2.0", apks: { "arm64-v8a": { ...apk("arm64-v8a"), url: "http://files.example/a.apk" } } }), null);
  assert.equal(appDownloads({ versionCode: 4, versionName: "1.2.0", apks: { x86_64: apk("x86_64") } }), null);
  assert.equal(appDownloads(null), null);
  assert.equal(appDownloads({ error: "NO_RELEASE" }), null);
});

test("sizes are shown in whole megabytes", () => {
  assert.equal(megabytes(27880172), "28 Mo");
  assert.equal(megabytes(200_000), "1 Mo");
});

test("iPhones and iPads are recognised, Android phones and computers are not", () => {
  assert.equal(isAppleMobile("Mozilla/5.0 (iPhone; CPU iPhone OS 16_7_10 like Mac OS X) Safari/604.1", 5), true);
  assert.equal(isAppleMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.0 Safari/605.1.15", 5), true);
  assert.equal(isAppleMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.0 Safari/605.1.15", 0), false);
  assert.equal(isAppleMobile("Mozilla/5.0 (Linux; Android 13; SM-A326B) Chrome/131.0 Mobile", 5), false);
});
