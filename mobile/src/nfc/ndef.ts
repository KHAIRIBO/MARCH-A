// NDEF helpers (no native code): URI records as read from tags and as emitted by the receive screen.

export type NfcAvailability = "ready" | "off" | "unsupported";

export function nfcAvailability(supported: boolean, enabled: boolean): NfcAvailability {
  if (!supported) return "unsupported";
  return enabled ? "ready" : "off";
}

// NFC Forum URI Record Type Definition, prefix codes 0x00–0x04 cover every link MARCHA writes.
const prefixes = ["", "http://www.", "https://www.", "http://", "https://"];

/** Payload of a URI record → URL. */
export function decodeNdefUri(payload: number[]): string {
  const prefix = prefixes[payload[0]] ?? "";
  return prefix + String.fromCharCode(...payload.slice(1));
}

export type RecordLike = { tnf: number; type: number[] | string; payload: number[] };

/** The first URI record (TNF well-known, type "U") of an NDEF message. */
export function firstUri(records: RecordLike[] | undefined): string | null {
  for (const record of records ?? []) {
    const type = typeof record.type === "string" ? record.type : String.fromCharCode(...record.type);
    if (record.tnf === 0x01 && type === "U" && record.payload.length > 1) return decodeNdefUri(record.payload);
  }
  return null;
}

/** One short URI record (MB, ME, SR, TNF well-known), as the Kotlin HCE service builds it. */
export function encodeNdefUriMessage(url: string): number[] {
  let code = 0;
  for (let index = prefixes.length - 1; index > 0; index -= 1) {
    if (url.startsWith(prefixes[index])) { code = index; break; }
  }
  const rest = Array.from(url.slice(prefixes[code].length), (char) => char.charCodeAt(0));
  return [0xd1, 0x01, rest.length + 1, 0x55, code, ...rest];
}
