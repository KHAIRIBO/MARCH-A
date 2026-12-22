// TEMPORARY (visual check on Expo web, not committed): no NFC on the web.
import type { MarchaLink } from "@/lib/links";
import type { NfcAvailability } from "./ndef";

export { nfcAvailability, type NfcAvailability } from "./ndef";
export { NfcAbortedError, NfcOffError } from "./read-loop";

export async function getNfcAvailability(): Promise<NfcAvailability> { return "unsupported"; }
export async function getEmulationAvailability(): Promise<NfcAvailability> { return "unsupported"; }
export function holdReaderMode(): () => void { return () => undefined; }
export function readMarchaTag(_hosts: string[], _signal: AbortSignal): Promise<MarchaLink> { return new Promise(() => undefined); }
export async function openNfcSettings(): Promise<void> {}
export async function startEmulation(_url: string): Promise<void> {}
export async function stopEmulation(): Promise<void> {}
