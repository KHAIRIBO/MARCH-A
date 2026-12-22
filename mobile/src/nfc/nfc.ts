// Native NFC: read tags with react-native-nfc-manager (Android reader mode, iPhone reading sheet),
// emulate a tag with the local marcha-hce module (Android only).
import { Platform } from "react-native";
import NfcManager, { NfcAdapter, NfcTech } from "react-native-nfc-manager";
import { isHceSupported, setBadge, startEmulation as startHce, stopEmulation as stopHce } from "../../modules/marcha-hce";
import type { MarchaLink } from "@/lib/links";
import { nfcAvailability, type NfcAvailability } from "./ndef";
import { readLinkOnce, readLinkWith, type OnceDriver, type TagDriver } from "./read-loop";
import { createReaderHold } from "./reader-hold";

export { nfcAvailability, type NfcAvailability } from "./ndef";
export { NfcAbortedError, NfcNotMarchaError, NfcOffError } from "./read-loop";

/** iPhone: Apple opens a reading sheet, so reading starts from a button and reads one tag. */
export const nfcNeedsButton = Platform.OS === "ios";

let started: Promise<void> | null = null;
function ensureStarted(): Promise<void> {
  started ??= NfcManager.start().catch((error: unknown) => {
    started = null;
    throw error;
  });
  return started;
}

/** Can this phone read NFC tags right now? */
export async function getNfcAvailability(): Promise<NfcAvailability> {
  try {
    if (!(await NfcManager.isSupported())) return "unsupported";
    await ensureStarted();
    return nfcAvailability(true, await NfcManager.isEnabled());
  } catch {
    return "unsupported";
  }
}

/** Can this phone answer NFC readers (badge, receive screen)? Android with HCE only; never an iPhone. */
export function canActAsBadge(): boolean {
  return isHceSupported();
}

/** Can this phone act as an NFC tag (receive screen)? */
export async function getEmulationAvailability(): Promise<NfcAvailability> {
  if (!isHceSupported()) return "unsupported";
  return getNfcAvailability();
}

// Reader mode: the phone does not also act as a tag and Android does not open the browser for the badge's link.
const readerModeFlags = NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V;

const nativeDriver: TagDriver = {
  async waitForTag() {
    await NfcManager.requestTechnology(NfcTech.Ndef, { isReaderModeEnabled: true, readerModeFlags });
    return NfcManager.getTag();
  },
  cancel: () => NfcManager.cancelTechnologyRequest(),
  isEnabled: () => NfcManager.isEnabled(),
};

const readerHold = createReaderHold({
  register: async () => {
    await ensureStarted();
    await NfcManager.registerTagEvent({ isReaderModeEnabled: true, readerModeFlags });
  },
  unregister: () => NfcManager.unregisterTagEvent(),
  releaseDelayMs: 1500,
});

/**
 * Keeps reader mode on (tags are ignored, the browser does not open) until the returned function is called.
 * Used by the screens that follow a read, while the badge or the other phone may still be close.
 */
export function holdReaderMode(): () => void {
  // An iPhone never opens a link from a tag while the app is open, and registering would show a reading sheet.
  if (nfcNeedsButton) return () => undefined;
  return readerHold.hold();
}

/** Resolves with the first MARCHA link read (badge or receiving phone); other tags are ignored. */
export async function readMarchaTag(allowedHosts: string[], signal: AbortSignal): Promise<MarchaLink> {
  await ensureStarted();
  const release = readerHold.hold();
  try {
    await readerHold.ready();
    return await readLinkWith(nativeDriver, allowedHosts, signal);
  } finally {
    release();
  }
}

const iosDriver: OnceDriver = {
  async waitForTag() {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: "Approchez le haut de l'iPhone du badge MARCHA ou du téléphone de la caisse." });
    return NfcManager.getTag();
  },
  async done(message) {
    await NfcManager.setAlertMessageIOS(message);
    await NfcManager.invalidateSessionIOS();
  },
  async fail(message) {
    await NfcManager.invalidateSessionWithErrorIOS(message);
  },
  async cancel() {
    await NfcManager.cancelTechnologyRequest();
  },
};

/** iPhone: opens the reading sheet once and resolves with the MARCHA link read. */
export async function readMarchaTagOnce(allowedHosts: string[], signal: AbortSignal): Promise<MarchaLink> {
  await ensureStarted();
  return readLinkOnce(iosDriver, allowedHosts, signal);
}

export async function openNfcSettings(): Promise<void> {
  await NfcManager.goToNfcSetting().catch(() => false);
}

/** Answers NFC readers with this URL (an NDEF URI record) until stopEmulation. */
export async function startEmulation(url: string): Promise<void> {
  startHce(url);
}

export async function stopEmulation(): Promise<void> {
  stopHce();
}

/** An employee phone’s pay link, answered to NFC readers even in the background (null: none). */
export function setPayBadge(url: string | null): void {
  if (isHceSupported()) setBadge(url);
}
