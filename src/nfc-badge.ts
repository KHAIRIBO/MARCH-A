// How an employee programs their NFC pay badge from the /employe page.

export type NfcBadgeMode = "write" | "ios" | "manual";

/**
 * "write": Chrome on Android writes the sticker from the page (Web NFC).
 * "ios": an iPhone cannot emit NFC and Safari has no Web NFC, but an NFC app can write the link on a sticker.
 * "manual": any other browser: copy the link and write it with an NFC app.
 */
export function nfcBadgeMode({ hasWebNfc, userAgent, maxTouchPoints }: { hasWebNfc: boolean; userAgent: string; maxTouchPoints: number }): NfcBadgeMode {
  if (hasWebNfc) return "write";
  // iPadOS in desktop mode says "Macintosh" but has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "ios";
  return "manual";
}
