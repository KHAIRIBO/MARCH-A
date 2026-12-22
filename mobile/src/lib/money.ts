// Amounts are TND with 3 decimals ("124,500 DT"). Same input rules as the server (parseAmountTnd).

const narrowNoBreakSpace = "\u202f";

/** "124,500 DT", "1 250,000 DT", "-8,200 DT". Written by hand so it does not depend on the device's Intl data. */
export function formatTnd(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  const [whole, decimals] = Math.abs(amount).toFixed(3).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, narrowNoBreakSpace);
  return `${sign}${grouped},${decimals} DT`;
}

/** A positive amount typed by the user: comma or dot, at most 3 decimals, at most 10 000. */
export function parseTndInput(text: string): number | null {
  const normalized = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  if (amount <= 0 || amount > 10000) return null;
  return amount;
}
