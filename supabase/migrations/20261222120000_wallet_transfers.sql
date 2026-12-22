-- MARCHA wallet transfers between customers, account numbers and per-user daily limits.
-- Apply by hand in the Supabase SQL editor, after 20261220260000_shop_sales.sql.
-- Only adds things: no data is deleted, and the file can be replayed safely.
-- Test afterwards with supabase/tests/wallet_transfer_test.sql (14 PASS, rolled back).

-- ---------------------------------------------------------------------------
-- 1. Account numbers (10 digits, last one a Luhn check digit) and daily limits
-- ---------------------------------------------------------------------------
ALTER TABLE public."User" ADD COLUMN IF NOT EXISTS "accountNumber" text;
ALTER TABLE public."User" ADD COLUMN IF NOT EXISTS "transferDailyLimitTnd" numeric(12,3) NOT NULL DEFAULT 100;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_transferDailyLimitTnd_check') THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT "User_transferDailyLimitTnd_check" CHECK ("transferDailyLimitTnd" >= 0 AND "transferDailyLimitTnd" <= 10000);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "User_accountNumber_key" ON public."User" ("accountNumber");

-- Luhn check digit of a string of digits (the digit to append).
CREATE OR REPLACE FUNCTION public.account_number_luhn(p_payload text) RETURNS int
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  total int := 0;
  digit int;
  position_from_right int;
BEGIN
  FOR position_from_right IN 0 .. length(p_payload) - 1 LOOP
    digit := substr(p_payload, length(p_payload) - position_from_right, 1)::int;
    IF position_from_right % 2 = 0 THEN
      digit := digit * 2;
      IF digit > 9 THEN digit := digit - 9; END IF;
    END IF;
    total := total + digit;
  END LOOP;
  RETURN (10 - total % 10) % 10;
END;
$$;

-- A random, unused account number. Not a secret: it only lets someone send credit to the account.
CREATE OR REPLACE FUNCTION public.generate_account_number() RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  payload text;
  candidate text;
BEGIN
  LOOP
    payload := (1 + floor(random() * 9))::int::text || lpad(floor(random() * 100000000)::bigint::text, 8, '0');
    candidate := payload || public.account_number_luhn(payload)::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public."User" WHERE "accountNumber" = candidate);
  END LOOP;
  RETURN candidate;
END;
$$;

CREATE OR REPLACE FUNCTION public.user_account_number_default() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW."accountNumber" IS NULL THEN
    NEW."accountNumber" := public.generate_account_number();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "User_account_number_default" ON public."User";
CREATE TRIGGER "User_account_number_default"
  BEFORE INSERT ON public."User"
  FOR EACH ROW EXECUTE FUNCTION public.user_account_number_default();

-- Existing accounts, one by one so each new number sees the previous ones.
DO $$
DECLARE
  row_id text;
BEGIN
  FOR row_id IN SELECT "id" FROM public."User" WHERE "accountNumber" IS NULL LOOP
    UPDATE public."User" SET "accountNumber" = public.generate_account_number() WHERE "id" = row_id;
  END LOOP;
END $$;
ALTER TABLE public."User" ALTER COLUMN "accountNumber" SET NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Transfers and receive tokens (server only: RLS on, no policies)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."WalletTransfer" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "senderUserId" text NOT NULL REFERENCES public."User" ("id") ON DELETE CASCADE,
  "recipientUserId" text NOT NULL REFERENCES public."User" ("id") ON DELETE CASCADE,
  "amountTnd" numeric(12,3) NOT NULL CHECK ("amountTnd" > 0),
  "note" text CHECK ("note" IS NULL OR char_length("note") <= 80),
  "method" text NOT NULL CHECK ("method" IN ('nfc', 'qr', 'account')),
  "clientRequestId" text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
-- The same send, retried after a network error, is stored once.
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransfer_sender_request_key"
  ON public."WalletTransfer" ("senderUserId", "clientRequestId");
CREATE INDEX IF NOT EXISTS "WalletTransfer_sender_createdAt_idx"
  ON public."WalletTransfer" ("senderUserId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "WalletTransfer_recipient_createdAt_idx"
  ON public."WalletTransfer" ("recipientUserId", "createdAt" DESC);

-- A 2-minute, single-use token. 'receive': shown by the recipient (NFC / QR).
-- 'lookup': created when a sender types an account number, usable by that sender only.
CREATE TABLE IF NOT EXISTS public."ReceiveToken" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tokenHash" text NOT NULL UNIQUE,
  "userId" text NOT NULL REFERENCES public."User" ("id") ON DELETE CASCADE,
  "kind" text NOT NULL DEFAULT 'receive' CHECK ("kind" IN ('receive', 'lookup')),
  "issuedToUserId" text REFERENCES public."User" ("id") ON DELETE CASCADE,
  "amountTnd" numeric(12,3) CHECK ("amountTnd" IS NULL OR "amountTnd" > 0),
  "expiresAt" timestamptz NOT NULL,
  "usedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ReceiveToken_user_kind_idx" ON public."ReceiveToken" ("userId", "kind") WHERE "usedAt" IS NULL;

ALTER TABLE public."WalletTransfer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ReceiveToken" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."WalletTransaction" ADD COLUMN IF NOT EXISTS "transferId" text
  REFERENCES public."WalletTransfer" ("id") ON DELETE SET NULL;
ALTER TABLE public."WalletTransaction" DROP CONSTRAINT IF EXISTS "WalletTransaction_type_check";
ALTER TABLE public."WalletTransaction"
  ADD CONSTRAINT "WalletTransaction_type_check"
  CHECK ("type" IN ('signup_bonus', 'recharge_code', 'order_payment', 'order_refund', 'pos_payment', 'pos_refund', 'transfer_out', 'transfer_in'));
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_transfer_out_once"
  ON public."WalletTransaction" ("transferId") WHERE "type" = 'transfer_out';
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_transfer_in_once"
  ON public."WalletTransaction" ("transferId") WHERE "type" = 'transfer_in';

-- ---------------------------------------------------------------------------
-- 3. Money functions
-- ---------------------------------------------------------------------------

-- Total sent by a user since midnight, Tunis time.
CREATE OR REPLACE FUNCTION public.transfer_sent_today(p_user_id text) RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(sum("amountTnd"), 0)
  FROM public."WalletTransfer"
  WHERE "senderUserId" = p_user_id
    AND "createdAt" >= (date_trunc('day', now() AT TIME ZONE 'Africa/Tunis') AT TIME ZONE 'Africa/Tunis');
$$;

CREATE OR REPLACE FUNCTION public.wallet_transfer(
  p_sender_id text,
  p_token_hash text,
  p_amount numeric,
  p_method text,
  p_client_request_id text,
  p_note text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  existing public."WalletTransfer"%ROWTYPE;
  token public."ReceiveToken"%ROWTYPE;
  sender public."User"%ROWTYPE;
  recipient public."User"%ROWTYPE;
  transfer_id text;
  transfer_reference text;
  sender_balance numeric;
BEGIN
  -- 1. A retried send returns the first result, without a second debit.
  SELECT * INTO existing FROM public."WalletTransfer"
  WHERE "senderUserId" = p_sender_id AND "clientRequestId" = p_client_request_id;

  -- 2. The token says who receives, and possibly how much.
  IF existing."id" IS NULL THEN
    SELECT * INTO token FROM public."ReceiveToken" WHERE "tokenHash" = p_token_hash FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'TOKEN_INVALID'; END IF;
    IF token."usedAt" IS NOT NULL THEN
      -- A retry that arrived while the first attempt was still committing waited on the lock above.
      -- Look again now that the first attempt is visible, and return it rather than TOKEN_USED.
      SELECT * INTO existing FROM public."WalletTransfer"
      WHERE "senderUserId" = p_sender_id AND "clientRequestId" = p_client_request_id;
      IF existing."id" IS NULL THEN RAISE EXCEPTION 'TOKEN_USED'; END IF;
    END IF;
  END IF;

  IF existing."id" IS NOT NULL THEN
    SELECT * INTO recipient FROM public."User" WHERE "id" = existing."recipientUserId";
    SELECT * INTO sender FROM public."User" WHERE "id" = p_sender_id;
    RETURN jsonb_build_object(
      'transferId', existing."id",
      'amountTnd', existing."amountTnd",
      'senderBalanceTnd', sender."walletBalanceTnd",
      'recipientUserId', recipient."id",
      'recipientFirstName', recipient."firstName",
      'recipientLastName', recipient."lastName",
      'senderFirstName', sender."firstName",
      'senderLastName', sender."lastName",
      'replayed', true
    );
  END IF;

  IF token."expiresAt" < now() THEN RAISE EXCEPTION 'TOKEN_EXPIRED'; END IF;
  IF token."kind" = 'lookup' AND token."issuedToUserId" IS DISTINCT FROM p_sender_id THEN RAISE EXCEPTION 'TOKEN_INVALID'; END IF;
  IF token."amountTnd" IS NOT NULL AND token."amountTnd" <> p_amount THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;

  -- 3. Basic rules.
  IF token."userId" = p_sender_id THEN RAISE EXCEPTION 'CANNOT_SEND_SELF'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 3) THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;

  -- 4. Lock both accounts in id order, so two crossed transfers cannot deadlock.
  PERFORM 1 FROM public."User" WHERE "id" IN (p_sender_id, token."userId") ORDER BY "id" FOR UPDATE;
  SELECT * INTO sender FROM public."User" WHERE "id" = p_sender_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;
  SELECT * INTO recipient FROM public."User" WHERE "id" = token."userId";
  IF NOT FOUND THEN RAISE EXCEPTION 'RECIPIENT_NOT_FOUND'; END IF;
  IF NOT recipient."isActive" THEN RAISE EXCEPTION 'RECIPIENT_INACTIVE'; END IF;
  IF sender."transferDailyLimitTnd" = 0 THEN RAISE EXCEPTION 'TRANSFERS_DISABLED'; END IF;
  -- The sender row is locked, so two sends at the same time cannot pass the limit together.
  IF public.transfer_sent_today(p_sender_id) + p_amount > sender."transferDailyLimitTnd" THEN
    RAISE EXCEPTION 'DAILY_LIMIT';
  END IF;

  -- 5. Move the credit.
  UPDATE public."ReceiveToken" SET "usedAt" = now() WHERE "id" = token."id";
  INSERT INTO public."WalletTransfer" ("senderUserId", "recipientUserId", "amountTnd", "note", "method", "clientRequestId")
  VALUES (p_sender_id, recipient."id", p_amount, NULLIF(btrim(p_note), ''), p_method, p_client_request_id)
  RETURNING "id" INTO transfer_id;
  -- Same format as receiptReference() on the server.
  transfer_reference := 'MAR-' || upper(left(regexp_replace(transfer_id, '[^a-zA-Z0-9]', '', 'g'), 8));

  sender_balance := public.wallet_apply_ref(p_sender_id, -p_amount, 'transfer_out', transfer_reference, NULL, NULL, p_sender_id, NULL);
  PERFORM public.wallet_apply_ref(recipient."id", p_amount, 'transfer_in', transfer_reference, NULL, NULL, p_sender_id, NULL);
  UPDATE public."WalletTransaction" SET "transferId" = transfer_id
  WHERE "transferId" IS NULL AND "reference" = transfer_reference
    AND (("userId" = p_sender_id AND "type" = 'transfer_out') OR ("userId" = recipient."id" AND "type" = 'transfer_in'));

  RETURN jsonb_build_object(
    'transferId', transfer_id,
    'amountTnd', p_amount,
    'senderBalanceTnd', sender_balance,
    'recipientUserId', recipient."id",
    'recipientFirstName', recipient."firstName",
    'recipientLastName', recipient."lastName",
    'senderFirstName', sender."firstName",
    'senderLastName', sender."lastName",
    'replayed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.account_number_luhn(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_account_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.user_account_number_default() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transfer_sent_today(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wallet_transfer(text, text, numeric, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_number_luhn(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.generate_account_number() TO service_role;
GRANT EXECUTE ON FUNCTION public.transfer_sent_today(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_transfer(text, text, numeric, text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Rollback (manual, only if needed). Transfers already made stay in the
-- balances; dropping the tables only removes their history.
--   DROP FUNCTION public.wallet_transfer(text, text, numeric, text, text, text);
--   DROP FUNCTION public.transfer_sent_today(text);
--   DROP TRIGGER "User_account_number_default" ON public."User";
--   DROP FUNCTION public.user_account_number_default();
--   DROP FUNCTION public.generate_account_number();
--   DROP FUNCTION public.account_number_luhn(text);
--   ALTER TABLE public."WalletTransaction" DROP COLUMN "transferId";
--   DROP TABLE public."ReceiveToken";
--   DROP TABLE public."WalletTransfer";
--   ALTER TABLE public."User" DROP COLUMN "transferDailyLimitTnd";
--   ALTER TABLE public."User" DROP COLUMN "accountNumber";
--   (Re-adding the old WalletTransaction_type_check fails while transfer rows exist.)
-- ---------------------------------------------------------------------------
