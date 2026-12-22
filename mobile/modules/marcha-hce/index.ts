import { requireOptionalNativeModule } from "expo";

// Local Expo module (android/): emulates an NFC tag holding the receive link. Absent in tests and Expo Go.
type MarchaHceModule = { isSupported(): boolean; start(url: string): void; stop(): void; setBadge(url: string | null): void };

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

/** The link answered when no screen emits its own: kept by the native side, also in the background. */
export function setBadge(url: string | null): void {
  native?.setBadge(url);
}
