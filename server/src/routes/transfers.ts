import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { logActivity, logFailure } from "../activity.js";
import { config } from "../config.js";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireUser } from "../middleware/auth.js";
import { notify } from "../notifications.js";
import { receiptReference } from "../payments-core.js";
import {
  generateTransferToken,
  hashTransferToken,
  isValidAccountNumber,
  matchTransferError,
  normalizeAccountNumber,
  parseAmountTnd,
  publicOrigin,
  publicReceiveUrl,
  receiveTokensToReplace,
  remainingToday,
  shortName,
} from "../transfers-core.js";

// Transfers of MARCHA credit between customers (mobile app). The sender always
// comes from the session; the recipient always comes from a short-lived token.
const router = Router();
router.use(requireUser);
router.use((_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
});

const tokenLifetimeMs = 2 * 60 * 1000;
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{24,64}$/);

const lookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => `transfer-lookup:${request.userId ?? "anonymous"}`,
});

// The receive screen renews its token about once a minute, plus after each credit and amount change.
const receiveTokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => `transfer-receive-token:${request.userId ?? "anonymous"}`,
});

const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (request) => `transfer-send:${request.userId ?? "anonymous"}`,
});

type DbError = { code?: string; message: string } | null;

/** Before migration 20261222120000 the tables, columns and functions do not exist. */
function throwIfMigrationMissing(error: DbError): void {
  if (!error) return;
  if (["PGRST202", "PGRST205", "42P01", "42703", "42883"].includes(error.code ?? "")
    || /accountNumber|transferDailyLimitTnd|ReceiveToken|WalletTransfer|transfer_sent_today|wallet_transfer/.test(error.message)) {
    throw new HttpError(503, "TRANSFER_MIGRATION_REQUIRED", "Apply the latest Supabase migration to enable transfers.");
  }
}

async function loadToken(token: string) {
  const { data, error } = await supabase.from("ReceiveToken")
    .select("id,userId,kind,issuedToUserId,amountTnd,expiresAt,usedAt").eq("tokenHash", hashTransferToken(token)).maybeSingle();
  throwIfMigrationMissing(error);
  if (error) throw new Error(`Could not load transfer link: ${error.message}`);
  return data;
}

async function loadName(userId: string): Promise<string> {
  const { data, error } = await supabase.from("User").select("firstName,lastName").eq("id", userId).maybeSingle();
  if (error) throw new Error(`Could not load account: ${error.message}`);
  return shortName(data?.firstName, data?.lastName);
}

async function fail(request: Parameters<typeof logFailure>[0], status: number, code: string, message: string, details: Record<string, unknown> = {}): Promise<never> {
  await logFailure(request, "transfer", code, details);
  throw new HttpError(status, code, message);
}

router.get("/me", async (request, response) => {
  const [{ data: user, error }, { data: sent, error: sentError }] = await Promise.all([
    supabase.from("User").select("accountNumber,transferDailyLimitTnd").eq("id", request.userId).maybeSingle(),
    supabase.rpc("transfer_sent_today", { p_user_id: request.userId }),
  ]);
  throwIfMigrationMissing(error);
  throwIfMigrationMissing(sentError);
  if (error) throw new Error(`Could not load account: ${error.message}`);
  if (sentError) throw new Error(`Could not load today's transfers: ${sentError.message}`);
  const dailyLimitTnd = Number(user?.transferDailyLimitTnd ?? 0);
  const sentTodayTnd = Number(sent ?? 0);
  response.json({
    accountNumber: user?.accountNumber ?? null,
    dailyLimitTnd,
    sentTodayTnd,
    remainingTodayTnd: remainingToday(dailyLimitTnd, sentTodayTnd),
  });
});

// The recipient's screen (NFC / QR): one live token at a time.
router.post("/receive-token", receiveTokenLimiter, async (request, response) => {
  const body = z.object({ amountTnd: z.union([z.number(), z.string()]).nullish() }).parse(request.body ?? {});
  let amountTnd: number | null = null;
  if (body.amountTnd !== undefined && body.amountTnd !== null && body.amountTnd !== "") {
    amountTnd = parseAmountTnd(body.amountTnd);
    if (amountTnd === null) throw new HttpError(400, "INVALID_AMOUNT", "This amount is not valid.");
  }
  const { data: unused, error: unusedError } = await supabase.from("ReceiveToken").select("id,amountTnd,expiresAt")
    .eq("userId", request.userId).eq("kind", "receive").is("usedAt", null);
  throwIfMigrationMissing(unusedError);
  if (unusedError) throw new Error(`Could not load transfer links: ${unusedError.message}`);
  const replaced = receiveTokensToReplace(unused ?? [], amountTnd, Date.now());
  if (replaced.length > 0) {
    const { error: cleanupError } = await supabase.from("ReceiveToken").delete().in("id", replaced).is("usedAt", null);
    if (cleanupError) throw new Error(`Could not replace transfer link: ${cleanupError.message}`);
  }

  const token = generateTransferToken();
  const expiresAt = new Date(Date.now() + tokenLifetimeMs).toISOString();
  const { error } = await supabase.from("ReceiveToken").insert({
    tokenHash: hashTransferToken(token), userId: request.userId, kind: "receive", amountTnd, expiresAt,
  });
  throwIfMigrationMissing(error);
  if (error) throw new Error(`Could not create transfer link: ${error.message}`);
  // expiresInMs lets the phone schedule the renewal without trusting its own clock.
  response.status(201).json({ token, url: publicReceiveUrl(publicOrigin(config), token), expiresAt, expiresInMs: tokenLifetimeMs, amountTnd });
});

// The sender's phone read a token (NFC / QR): who will receive, and how much if fixed.
router.get("/receive-token/:token", async (request, response) => {
  const parsed = tokenSchema.safeParse(request.params.token);
  if (!parsed.success) return fail(request, 404, "TOKEN_INVALID", "This transfer link is not valid.");
  const row = await loadToken(parsed.data);
  if (!row || (row.kind === "lookup" && row.issuedToUserId !== request.userId)) {
    return fail(request, 404, "TOKEN_INVALID", "This transfer link is not valid.");
  }
  if (row.usedAt) return fail(request, 409, "TOKEN_USED", "This transfer link was already used.");
  if (new Date(row.expiresAt).getTime() < Date.now()) throw new HttpError(409, "TOKEN_EXPIRED", "This transfer link has expired.");
  if (row.userId === request.userId) throw new HttpError(409, "CANNOT_SEND_SELF", "You cannot send credit to yourself.");
  response.json({
    recipientName: await loadName(row.userId),
    amountTnd: row.amountTnd === null ? null : Number(row.amountTnd),
    expiresAt: row.expiresAt,
  });
});

// The sender typed an account number: a lookup token stands for the recipient, never their id.
router.post("/lookup-account", lookupLimiter, async (request, response) => {
  const { accountNumber } = z.object({ accountNumber: z.string().trim().max(20) }).parse(request.body);
  if (!isValidAccountNumber(accountNumber)) {
    throw new HttpError(400, "ACCOUNT_NUMBER_INVALID", "This account number is not valid.");
  }
  const { data: recipient, error } = await supabase.from("User")
    .select("id,firstName,lastName,isActive").eq("accountNumber", normalizeAccountNumber(accountNumber)).maybeSingle();
  throwIfMigrationMissing(error);
  if (error) throw new Error(`Could not look up account: ${error.message}`);
  if (!recipient || !recipient.isActive) return fail(request, 404, "RECIPIENT_NOT_FOUND", "No account has this number.");
  if (recipient.id === request.userId) throw new HttpError(409, "CANNOT_SEND_SELF", "You cannot send credit to yourself.");

  const token = generateTransferToken();
  const { error: insertError } = await supabase.from("ReceiveToken").insert({
    tokenHash: hashTransferToken(token),
    userId: recipient.id,
    kind: "lookup",
    issuedToUserId: request.userId,
    expiresAt: new Date(Date.now() + tokenLifetimeMs).toISOString(),
  });
  if (insertError) throw new Error(`Could not prepare transfer: ${insertError.message}`);
  response.json({ recipientRef: token, recipientName: shortName(recipient.firstName, recipient.lastName) });
});

router.post("/", sendLimiter, async (request, response) => {
  const input = z.object({
    token: tokenSchema,
    amountTnd: z.union([z.number(), z.string()]),
    note: z.string().trim().max(80).optional(),
    method: z.enum(["nfc", "qr", "account"]),
    clientRequestId: z.string().uuid(),
  }).parse(request.body);
  const amountTnd = parseAmountTnd(input.amountTnd);
  if (amountTnd === null) throw new HttpError(400, "INVALID_AMOUNT", "This amount is not valid.");

  const { data, error } = await supabase.rpc("wallet_transfer", {
    p_sender_id: request.userId,
    p_token_hash: hashTransferToken(input.token),
    p_amount: amountTnd,
    p_method: input.method,
    p_client_request_id: input.clientRequestId,
    p_note: input.note ?? null,
  });
  if (error) {
    throwIfMigrationMissing(error);
    const match = matchTransferError(error.message);
    if (match) return fail(request, match.status, match.code, match.message, { amountTnd, method: input.method });
    throw new Error(`Could not send credit: ${error.message}`);
  }
  const result = data as {
    transferId: string; amountTnd: number; senderBalanceTnd: number; recipientUserId: string;
    recipientFirstName: string | null; recipientLastName: string | null;
    senderFirstName: string | null; senderLastName: string | null; replayed: boolean;
  };
  const amount = Number(result.amountTnd);
  const reference = receiptReference(result.transferId);
  const recipientName = shortName(result.recipientFirstName, result.recipientLastName);

  if (!result.replayed) {
    await Promise.all([
      notify(request.userId, {
        type: "transfer_sent",
        title: "Crédit envoyé",
        body: `${amount.toFixed(3)} TND envoyés à ${recipientName} · ${reference}`,
        link: "/compte",
      }),
      notify(result.recipientUserId, {
        type: "transfer_received",
        title: "Crédit reçu",
        body: `${amount.toFixed(3)} TND reçus de ${shortName(result.senderFirstName, result.senderLastName)} · ${reference}`,
        link: "/compte",
      }),
      logActivity(request, {
        action: "wallet_transfer",
        entityType: "wallet_transfer",
        entityId: result.transferId,
        summary: `Crédit envoyé à ${recipientName} : ${amount.toFixed(3)} TND (${input.method})`,
        details: { amountTnd: amount, method: input.method, recipientUserId: result.recipientUserId },
      }),
    ]);
  }
  response.json({
    transferId: result.transferId,
    amountTnd: amount,
    balanceTnd: Number(result.senderBalanceTnd),
    recipientName,
    reference,
    replayed: result.replayed,
  });
});

export default router;
