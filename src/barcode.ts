// Reads QR codes and barcodes from the camera: the browser's own BarcodeDetector when it can read QR codes
// (Chrome on Android, macOS), otherwise ZXing in WebAssembly served by the site (Chrome on Windows, Firefox, Safari).

export type DetectedCode = { rawValue: string };
export type CodeDetector = { detect: (source: CanvasImageSource) => Promise<DetectedCode[]> };
export type DetectorClass = (new (options: { formats: string[] }) => CodeDetector) & {
  getSupportedFormats?: () => Promise<string[]>;
};
type Deps = { native: DetectorClass | undefined; loadFallback: () => Promise<DetectorClass> };

/** A detector for these formats, or null when this browser cannot read codes at all. */
export async function createBarcodeDetector(formats: string[], deps: Deps = browserDeps()): Promise<CodeDetector | null> {
  if (deps.native && (await readsQr(deps.native))) return new deps.native({ formats });
  try {
    const Fallback = await deps.loadFallback();
    return new Fallback({ formats });
  } catch {
    return null;
  }
}

// Some desktop Chrome builds have BarcodeDetector but read nothing (no supported format).
async function readsQr(Native: DetectorClass): Promise<boolean> {
  if (!Native.getSupportedFormats) return true;
  try {
    return (await Native.getSupportedFormats()).includes("qr_code");
  } catch {
    return false;
  }
}

function browserDeps(): Deps {
  return {
    native: typeof window === "undefined" ? undefined : (window as Window & { BarcodeDetector?: DetectorClass }).BarcodeDetector,
    // Loaded only when needed: the WebAssembly (about 1 MB) is not downloaded where the browser reads codes itself.
    loadFallback: () => import("./barcode-fallback.ts").then((module) => module.FallbackDetector as unknown as DetectorClass),
  };
}
