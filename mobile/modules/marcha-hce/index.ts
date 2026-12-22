import { requireOptionalNativeModule } from "expo";

// Local Expo module (android/): emulates an NFC tag holding the receive link. Absent in tests and Expo Go.
type MarchaHceModule = { isSupported(): boolean; start(url: string): void; stop(): void };

const native = requireOptionalNativeModule<MarchaHceModule>("MarchaHce");

export function isHceSupported(): boolean {
  return native?.isSupported() ?? false;
}

export function startEmulation(url: string): void {
  native?.start(url);
}

export function stopEmulation(): void {
  native?.stop();
}
