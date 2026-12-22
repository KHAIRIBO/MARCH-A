// MARCHA payment links read by the camera (QR) or by NFC (the till phone or the sticker): /payer/<id> and /payer/e/<token>.

const payPathPattern = /^\/payer\/(?:e\/)?[A-Za-z0-9_-]{24,64}$/;

/** Only MARCHA payment links on this site are accepted: a scanned code never opens another website. */
export function payPathFromCode(value: string, origin = window.location.origin): string | null {
  try {
    const url = new URL(value.trim(), origin);
    if (url.origin !== origin || !payPathPattern.test(url.pathname)) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

export type NdefRecordLike = { recordType: string; data?: DataView | null; encoding?: string | null };

/** The payment path in an NFC message (its URL records), or null. */
export function payPathFromNdefRecords(records: readonly NdefRecordLike[], origin = window.location.origin): string | null {
  for (const record of records) {
    if ((record.recordType !== "url" && record.recordType !== "absolute-url") || !record.data) continue;
    const path = payPathFromCode(new TextDecoder(record.encoding ?? "utf-8").decode(record.data), origin);
    if (path) return path;
  }
  return null;
}
