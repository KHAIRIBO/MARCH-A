// Links carried by NFC tags and QR codes: the employee badge (/payer/e/<token>) and a receive screen (/recevoir/<token>).

export type MarchaLink = { kind: "pay"; token: string } | { kind: "receive"; token: string };

const tokenPattern = "([A-Za-z0-9_-]{24,64})";
const payPath = new RegExp(`^/payer/e/${tokenPattern}/?$`);
const receivePath = new RegExp(`^/recevoir/${tokenPattern}/?$`);

/** The MARCHA link in a URL, or null when the host is not MARCHA's or the path is unknown. */
export function parseMarchaLink(url: string, allowedHosts: string[]): MarchaLink | null {
  const match = /^https?:\/\/([^/:?#]+)(?::\d+)?(\/[^?#]*)?/i.exec(url.trim());
  if (!match) return null;
  const host = match[1].toLowerCase();
  if (!allowedHosts.map((allowed) => allowed.toLowerCase()).includes(host)) return null;
  const path = match[2] ?? "/";
  const pay = payPath.exec(path);
  if (pay) return { kind: "pay", token: pay[1] };
  const receive = receivePath.exec(path);
  if (receive) return { kind: "receive", token: receive[1] };
  return null;
}
