/// <reference types="vite/client" />
// ZXing (WebAssembly) behind the standard BarcodeDetector interface. The .wasm file is bundled and served by the site, not a CDN.
import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path),
  },
});

export const FallbackDetector = BarcodeDetector;
