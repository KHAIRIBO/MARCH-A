// Send flow rules. The clientRequestId is made once per draft, so every retry of "Envoyer" is the same send for the server.
import { randomUUID } from "expo-crypto";
import { errorMessage } from "@/lib/errors";
import { parseTndInput } from "@/lib/money";

export type SendMethod = "nfc" | "qr" | "account";

export type SendDraft = {
  token: string;
  method: SendMethod;
  recipientName: string;
  fixedAmountTnd: number | null;
  clientRequestId: string;
};

export function newDraft(input: Omit<SendDraft, "clientRequestId">): SendDraft {
  return { ...input, clientRequestId: randomUUID() };
}

const millimes = (amount: number) => Math.round(amount * 1000);

/** The amount to send (the request's fixed amount wins), or why it cannot be sent. */
export function canSubmit(draft: SendDraft, amountText: string, remainingTnd: number):
  { ok: true; amount: number } | { ok: false; reason: "amount" | "limit" } {
  const amount = draft.fixedAmountTnd ?? parseTndInput(amountText);
  if (amount === null) return { ok: false, reason: "amount" };
  if (millimes(amount) > millimes(remainingTnd)) return { ok: false, reason: "limit" };
  return { ok: true, amount };
}

const restartCodes = new Set(["TOKEN_EXPIRED", "TOKEN_USED", "TOKEN_INVALID"]);

/** The receiver's link is no longer usable (expired, used, or replaced by a newer one): start again. */
export function isRestartCode(code: string | undefined): boolean {
  return code !== undefined && restartCodes.has(code);
}

export function expiredMessage(method: SendMethod): string {
  if (method === "qr") return "Le QR code a expiré, scannez-le à nouveau.";
  if (method === "account") return "La demande a expiré, saisissez à nouveau le numéro de compte.";
  return errorMessage("TOKEN_EXPIRED");
}
