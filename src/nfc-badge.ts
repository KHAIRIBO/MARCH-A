// How an employee programs their NFC pay badge from the /employe page.
import { isAppleMobile } from "./app-download.ts";

export type NfcBadgeMode = "write" | "ios" | "manual";

/**
 * "write": Chrome on Android writes the sticker from the page (Web NFC).
 * "ios": an iPhone cannot emit NFC and Safari has no Web NFC, but an NFC app can write the link on a sticker.
 * "manual": any other browser: copy the link and write it with an NFC app.
 */
export function nfcBadgeMode({ hasWebNfc, userAgent, maxTouchPoints }: { hasWebNfc: boolean; userAgent: string; maxTouchPoints: number }): NfcBadgeMode {
  if (hasWebNfc) return "write";
  if (isAppleMobile(userAgent, maxTouchPoints)) return "ios";
  return "manual";
}
