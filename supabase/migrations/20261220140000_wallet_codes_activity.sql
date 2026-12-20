-- Customer credit (wallet), recharge codes sold at Ooredoo points and boutiques,
-- and an activity log so admins can see everything employees do.

-- ---------------------------------------------------------------------------
-- Wallet balance and history
-- ---------------------------------------------------------------------------
ALTER TABLE public."User" ADD COLUMN IF NOT EXISTS "walletBalanceTnd" numeric(12,3) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_walletBalance_nonnegative') THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT "User_walletBalance_nonnegative" CHECK ("walletBalanceTnd" >= 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public."WalletTransaction" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId" text NOT NULL REFERENCES public."User" ("id") ON DELETE CASCADE,
  "type" text NOT NULL CHECK ("type" IN ('signup_bonus', 'recharge_code', 'order_payment', 'order_refund')),
  "amountTnd" numeric(12,3) NOT NULL,
  "balanceAfterTnd" numeric(12,3) NOT NULL,
  "reference" text,
  "orderId" text REFERENCES public."Order" ("id") ON DELETE SET NULL,
  "rechargeCodeId" text,
  "createdByUserId" text,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "WalletTransaction_user_createdAt_idx"
  ON public."WalletTransaction" ("userId", "createdAt" DESC);
-- Each account gets the welcome bonus once; each order is paid and refunded at most once.
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_signup_bonus_once"
  ON public."WalletTransaction" ("userId") WHERE "type" = 'signup_bonus';
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_order_payment_once"
  ON public."WalletTransaction" ("orderId") WHERE "type" = 'order_payment';
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_order_refund_once"
  ON public."WalletTransaction" ("orderId") WHERE "type" = 'order_refund';

-- ---------------------------------------------------------------------------
-- Recharge codes (only a SHA-256 hash of each code is stored)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."RechargeCode" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "codeHash" text NOT NULL UNIQUE,
  "codeHint" text NOT NULL,
  "amountTnd" numeric(12,3) NOT NULL CHECK ("amountTnd" > 0),
  "channel" text NOT NULL CHECK ("channel" IN ('ooredoo', 'boutique')),
  "batchLabel" text,
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'redeemed', 'disabled')),
  "createdByUserId" text,
  "redeemedByUserId" text,
  "redeemedAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "RechargeCode_status_createdAt_idx" ON public."RechargeCode" ("status", "createdAt" DESC);

-- ---------------------------------------------------------------------------
-- Activity log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."ActivityLog" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "actorUserId" text NOT NULL,
  "actorRole" text NOT NULL,
  "action" text NOT NULL,
  "entityType" text,
  "entityId" text,
  "summary" text NOT NULL,
  "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ActivityLog_createdAt_idx" ON public."ActivityLog" ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "ActivityLog_actor_createdAt_idx" ON public."ActivityLog" ("actorUserId", "createdAt" DESC);

ALTER TABLE public."WalletTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RechargeCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ActivityLog" ENABLE ROW LEVEL SECURITY;

-- Orders paid with credit are recorded with collectedMethod = 'wallet'.
ALTER TABLE public."Payment" DROP CONSTRAINT IF EXISTS "Payment_collectedMethod_check";
ALTER TABLE public."Payment"
  ADD CONSTRAINT "Payment_collectedMethod_check"
  CHECK ("collectedMethod" IS NULL OR "collectedMethod" IN ('cash', 'card', 'wallet'));

-- Default welcome bonus: 1000 TND (admins can change it in the dashboard).
INSERT INTO public."Setting" ("key", "value", "updatedAt")
VALUES ('wallet', '{"signupBonusTnd": 1000}'::jsonb, now())
ON CONFLICT ("key") DO NOTHING;

-- ---------------------------------------------------------------------------
-- Functions (service role only)
-- ---------------------------------------------------------------------------

-- Adds (or with a negative amount, removes) credit and records it, atomically.
CREATE OR REPLACE FUNCTION public.wallet_apply(
  p_user_id text,
  p_amount numeric,
  p_type text,
  p_reference text,
  p_order_id text,
  p_recharge_code_id text,
  p_actor text
) RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
BEGIN
  SELECT "walletBalanceTnd" INTO current_balance FROM public."User"
  WHERE "id" = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;

  new_balance := current_balance + p_amount;
  IF new_balance < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;

  UPDATE public."User" SET "walletBalanceTnd" = new_balance WHERE "id" = p_user_id;

  INSERT INTO public."WalletTransaction" (
    "userId", "type", "amountTnd", "balanceAfterTnd", "reference", "orderId", "rechargeCodeId", "createdByUserId"
  ) VALUES (
    p_user_id, p_type, p_amount, new_balance, p_reference, p_order_id, p_recharge_code_id, p_actor
  );
  RETURN new_balance;
END;
$$;

-- Gives the welcome bonus configured in Setting 'wallet' once per account.
CREATE OR REPLACE FUNCTION public.grant_signup_bonus(p_user_id text)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  bonus numeric;
BEGIN
  SELECT COALESCE(("value"->>'signupBonusTnd')::numeric, 0) INTO bonus
  FROM public."Setting" WHERE "key" = 'wallet';
  IF bonus IS NULL OR bonus <= 0 THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM public."WalletTransaction" WHERE "userId" = p_user_id AND "type" = 'signup_bonus') THEN
    RETURN 0;
  END IF;
  PERFORM public.wallet_apply(p_user_id, bonus, 'signup_bonus', 'Bonus de bienvenue', NULL, NULL, NULL);
  RETURN bonus;
EXCEPTION WHEN unique_violation THEN
  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_recharge_code(p_code_hash text, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  code_row public."RechargeCode"%ROWTYPE;
  new_balance numeric;
BEGIN
  SELECT * INTO code_row FROM public."RechargeCode" WHERE "codeHash" = p_code_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CODE_INVALID'; END IF;
  IF code_row."status" = 'redeemed' THEN RAISE EXCEPTION 'CODE_ALREADY_USED'; END IF;
  IF code_row."status" <> 'active' THEN RAISE EXCEPTION 'CODE_DISABLED'; END IF;

  UPDATE public."RechargeCode"
  SET "status" = 'redeemed', "redeemedByUserId" = p_user_id, "redeemedAt" = now()
  WHERE "id" = code_row."id";

  new_balance := public.wallet_apply(
    p_user_id, code_row."amountTnd", 'recharge_code',
    'Code ' || code_row."channel" || ' …' || code_row."codeHint", NULL, code_row."id", p_user_id
  );
  RETURN jsonb_build_object('amountTnd', code_row."amountTnd", 'channel', code_row."channel", 'balanceTnd', new_balance);
END;
$$;

-- Creates the order and pays it from the customer's credit in one transaction:
-- if the balance is too low, no order is created.
CREATE OR REPLACE FUNCTION public.create_customer_order_with_wallet(
  p_user_id text,
  p_address_id text,
  p_delivery_zone_id text,
  p_items jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
  new_balance numeric;
BEGIN
  result := public.create_customer_order(p_user_id, p_address_id, p_delivery_zone_id, p_items);
  new_balance := public.wallet_apply(
    p_user_id, -((result->>'totalTnd')::numeric), 'order_payment',
    result->>'orderNumber', result->>'id', NULL, p_user_id
  );
  UPDATE public."Payment"
  SET "status" = 'paid', "collectedMethod" = 'wallet', "collectedAt" = now(),
      "collectedByUserId" = p_user_id, "updatedAt" = now()
  WHERE "orderId" = result->>'id';
  RETURN result || jsonb_build_object('paidWithWallet', true, 'walletBalanceTnd', new_balance);
END;
$$;

-- Gives the credit back when an order paid with credit is cancelled. Safe to call twice.
CREATE OR REPLACE FUNCTION public.refund_order_wallet(p_order_id text, p_actor text)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  payment_row public."WalletTransaction"%ROWTYPE;
BEGIN
  SELECT * INTO payment_row FROM public."WalletTransaction"
  WHERE "orderId" = p_order_id AND "type" = 'order_payment';
  IF NOT FOUND THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM public."WalletTransaction" WHERE "orderId" = p_order_id AND "type" = 'order_refund') THEN
    RETURN 0;
  END IF;
  PERFORM public.wallet_apply(
    payment_row."userId", -payment_row."amountTnd", 'order_refund',
    payment_row."reference", p_order_id, NULL, p_actor
  );
  RETURN -payment_row."amountTnd";
END;
$$;

-- Status change plus refund in one transaction.
CREATE OR REPLACE FUNCTION public.transition_order_status_with_refund(p_order_id text, p_new_status text, p_actor text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
  refunded numeric := 0;
BEGIN
  result := public.transition_order_status(p_order_id, p_new_status);
  IF p_new_status = 'cancelled' THEN
    refunded := public.refund_order_wallet(p_order_id, p_actor);
  END IF;
  RETURN result || jsonb_build_object('refundedTnd', refunded);
END;
$$;

REVOKE ALL ON FUNCTION public.wallet_apply(text, numeric, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_signup_bonus(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_recharge_code(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_customer_order_with_wallet(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_order_wallet(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transition_order_status_with_refund(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_apply(text, numeric, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_signup_bonus(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_recharge_code(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_order_with_wallet(text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_order_wallet(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.transition_order_status_with_refund(text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
