import assert from "node:assert/strict";
import test from "node:test";
import { createBarcodeDetector, type CodeDetector } from "./barcode.ts";

const made: string[] = [];
function fakeClass(name: string, supported?: string[]) {
  return class implements CodeDetector {
    static getSupportedFormats = supported ? async () => supported : undefined;
    constructor(public options: { formats: string[] }) { made.push(name); }
    async detect() { return [{ rawValue: name }]; }
  };
}

test("the browser's own detector is used when it reads QR codes", async () => {
  made.length = 0;
  const detector = await createBarcodeDetector(["qr_code"], {
    native: fakeClass("native", ["qr_code", "ean_13"]),
    loadFallback: async () => fakeClass("zxing"),
  });
  assert.deepEqual(made, ["native"]);
  assert.deepEqual(await detector?.detect({} as CanvasImageSource), [{ rawValue: "native" }]);
});

test("without a browser detector, ZXing reads the codes", async () => {
  made.length = 0;
  await createBarcodeDetector(["qr_code"], { native: undefined, loadFallback: async () => fakeClass("zxing") });
  assert.deepEqual(made, ["zxing"]);
});

test("a browser detector that reads no QR code is skipped (Chrome on Linux and Windows)", async () => {
  made.length = 0;
  await createBarcodeDetector(["qr_code"], { native: fakeClass("native", []), loadFallback: async () => fakeClass("zxing") });
  assert.deepEqual(made, ["zxing"]);
});

test("if ZXing cannot load either, there is no detector", async () => {
  const detector = await createBarcodeDetector(["qr_code"], { native: undefined, loadFallback: async () => { throw new Error("offline"); } });
  assert.equal(detector, null);
});
