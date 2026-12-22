// The till's amount keypad (French decimal comma) and who may open the till.

export const maxChargeTnd = 5000;

/** The text after pressing `key`: a digit, ",", "back" or "clear". Keys that would break the amount are ignored. */
export function pressKey(current: string, key: string): string {
  if (key === "clear") return "";
  if (key === "back") return current.slice(0, -1);
  if (key === ",") {
    if (current.includes(",")) return current;
    return current === "" ? "0," : `${current},`;
  }
  if (!/^\d$/.test(key)) return current;
  const [, decimals] = current.split(",");
  if (decimals !== undefined && decimals.length >= 3) return current;
  const next = current === "0" ? key : current + key;
  return toNumber(next) > maxChargeTnd ? current : next;
}

/** The amount to charge, or null when it is empty or outside 0.001–5000 DT. */
export function keypadAmount(text: string): number | null {
  if (!/^\d+(,\d{1,3})?$/.test(text)) return null;
  const value = toNumber(text);
  return value >= 0.001 && value <= maxChargeTnd ? value : null;
}

export function isCashier(roles: string[]): boolean {
  return roles.includes("employee") || roles.includes("admin");
}

function toNumber(text: string): number {
  return Number(text.replace(",", "."));
}
