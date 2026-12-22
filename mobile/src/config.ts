// Address of the MARCHA server (the same Express API as the website), set at build time.
// Emulator default: 10.0.2.2 is the host machine seen from the Android emulator.
export const apiUrl = (String(process.env.EXPO_PUBLIC_API_URL ?? "") || "http://10.0.2.2:4000").replace(/\/$/, "");

/** Hosts whose /payer/e/… and /recevoir/… links the app accepts from NFC tags and QR codes. */
export const linkHosts: string[] = [
  /^https?:\/\/([^/:?#]+)/i.exec(apiUrl)?.[1].toLowerCase() ?? "",
  ...String(process.env.EXPO_PUBLIC_LINK_HOSTS ?? "").split(",").map((host: string) => host.trim()).filter(Boolean),
];
