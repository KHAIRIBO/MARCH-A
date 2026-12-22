// Native NFC: read tags with react-native-nfc-manager (Android reader mode), emulate a tag with the local marcha-hce module.
import NfcManager, { NfcAdapter, NfcTech } from "react-native-nfc-manager";
import { isHceSupported, setBadge, startEmulation as startHce, stopEmulation as stopHce } from "../../modules/marcha-hce";
import type { MarchaLink } from "@/lib/links";
import { nfcAvailability, type NfcAvailability } from "./ndef";
import { readLinkWith, type TagDriver } from "./read-loop";
import { createReaderHold } from "./reader-hold";

export { nfcAvailability, type NfcAvailability } from "./ndef";
export { NfcAbortedError, NfcOffError } from "./read-loop";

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
