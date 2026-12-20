-- MARCHA POS upgrade: safer QR payments, POS refunds, order assignment,
-- notifications and financial reporting. Additive only: no data is deleted.
-- Rollback notes are at the end of the file.

-- ---------------------------------------------------------------------------
-- 1. Link wallet movements to QR payment requests; add POS refunds
-- ---------------------------------------------------------------------------
ALTER TABLE public."WalletTransaction" ADD COLUMN IF NOT EXISTS "paymentRequestId" text;

ALTER TABLE public."WalletTransaction" DROP CONSTRAINT IF EXISTS "WalletTransaction_type_check";
ALTER TABLE public."WalletTransaction"
  ADD CONSTRAINT "WalletTransaction_type_check"
  CHECK ("type" IN ('signup_bonus', 'recharge_code', 'order_payment', 'order_refund', 'pos_payment', 'pos_refund'));

-- A QR sale is paid at most once and refunded at most once.
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_pos_payment_once"
  ON public."WalletTransaction" ("paymentRequestId") WHERE "type" = 'pos_payment';
CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_pos_refund_once"
  ON public."WalletTransaction" ("paymentRequestId") WHERE "type" = 'pos_refund';
CREATE INDEX IF NOT EXISTS "WalletTransaction_type_createdAt_idx"
  ON public."WalletTransaction" ("type", "createdAt" DESC);

-- ---------------------------------------------------------------------------
-- 2. Payment requests: expired status and refund tracking
-- ---------------------------------------------------------------------------
ALTER TABLE public."PaymentRequest" DROP CONSTRAINT IF EXISTS "PaymentRequest_status_check";
ALTER TABLE public."PaymentRequest"
  ADD CONSTRAINT "PaymentRequest_status_check"
  CHECK ("status" IN ('pending', 'paid', 'cancelled', 'expired'));
ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "refundedAt" timestamptz;
ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "refundedByUserId" text;
CREATE INDEX IF NOT EXISTS "PaymentRequest_status_createdAt_idx"
  ON public."PaymentRequest" ("status", "createdAt" DESC);

-- ---------------------------------------------------------------------------
-- 3. Orders can be assigned to an employee
-- ---------------------------------------------------------------------------
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "assignedEmployeeId" text
  REFERENCES public."User" ("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "Order_assignedEmployeeId_idx" ON public."Order" ("assignedEmployeeId");

CREATE INDEX IF NOT EXISTS "Payment_collector_collectedAt_idx"
  ON public."Payment" ("collectedByUserId", "collectedAt" DESC);
CREATE INDEX IF NOT EXISTS "Payment_status_collectedAt_idx"
  ON public."Payment" ("status", "collectedAt" DESC);

-- ---------------------------------------------------------------------------
-- 4. In-app notifications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."Notification" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId" text NOT NULL REFERENCES public."User" ("id") ON DELETE CASCADE,
  "type" text NOT NULL,
  "title" text NOT NULL,
  "body" text,
  "link" text,
  "dedupeKey" text,
  "readAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "Notification_user_createdAt_idx" ON public."Notification" ("userId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "Notification_user_unread_idx" ON public."Notification" ("userId") WHERE "readAt" IS NULL;
-- Lets the server create "once per day" notifications (daily summary) safely.
CREATE UNIQUE INDEX IF NOT EXISTS "Notification_user_dedupe_key"
  ON public."Notification" ("userId", "dedupeKey") WHERE "dedupeKey" IS NOT NULL;
ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 5. wallet_apply with a payment request reference
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wallet_apply_ref(
  p_user_id text,
  p_amount numeric,
  p_type text,
  p_reference text,
  p_order_id text,
  p_recharge_code_id text,
  p_actor text,
  p_payment_request_id text
) RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
BEGIN
  -- Row lock: two payments from the same account run one after the other,
  -- so the same credit can never be spent twice.
  SELECT "walletBalanceTnd" INTO current_balance FROM public."User"
  WHERE "id" = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;

  new_balance := current_balance + p_amount;
  IF new_balance < 0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE'; END IF;

  UPDATE public."User" SET "walletBalanceTnd" = new_balance WHERE "id" = p_user_id;

  INSERT INTO public."WalletTransaction" (
    "userId", "type", "amountTnd", "balanceAfterTnd", "reference", "orderId",
    "rechargeCodeId", "createdByUserId", "paymentRequestId"
  ) VALUES (
    p_user_id, p_type, p_amount, new_balance, p_reference, p_order_id,
    p_recharge_code_id, p_actor, p_payment_request_id
  );
  RETURN new_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.wallet_apply(
  p_user_id text,
  p_amount numeric,
  p_type text,
  p_reference text,
  p_order_id text,
  p_recharge_code_id text,
  p_actor text
) RETURNS numeric
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.wallet_apply_ref(p_user_id, p_amount, p_type, p_reference, p_order_id, p_recharge_code_id, p_actor, NULL);
$$;

-- ---------------------------------------------------------------------------
-- 6. pay_payment_request: stricter checks and safe retries
-- ---------------------------------------------------------------------------
-- p_user_id is always the signed-in customer, taken by the server from the
-- Supabase session (never from the browser). Only service_role may call this.
CREATE OR REPLACE FUNCTION public.pay_payment_request(p_request_id text, p_pay_token text, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  employee_id text;
  request_row public."PaymentRequest"%ROWTYPE;
  order_row public."Order"%ROWTYPE;
  payment_row public."Payment"%ROWTYPE;
  new_balance numeric;
  current_balance numeric;
BEGIN
  SELECT pp."employeeUserId" INTO employee_id
  FROM public."EmployeePayPoint" pp
  WHERE pp."token" = p_pay_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAY_POINT_NOT_FOUND'; END IF;

  -- The QR code only works while its owner is an active employee (or admin).
  IF NOT EXISTS (
    SELECT 1 FROM public."User" u
    JOIN public."UserRole" ur ON ur."userId" = u."id"
    JOIN public."Role" r ON r."id" = ur."roleId"
    WHERE u."id" = employee_id AND u."isActive" AND r."name" IN ('employee', 'admin')
  ) THEN
    RAISE EXCEPTION 'PAY_POINT_INACTIVE';
  END IF;

  SELECT * INTO request_row FROM public."PaymentRequest"
  WHERE "id" = p_request_id AND "employeeUserId" = employee_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;

  -- Retrying a payment that this customer already made returns the same result.
  IF request_row."status" = 'paid' THEN
    IF request_row."paidByUserId" = p_user_id THEN
      SELECT "walletBalanceTnd" INTO current_balance FROM public."User" WHERE "id" = p_user_id;
      RETURN jsonb_build_object(
        'requestId', request_row."id", 'employeeUserId', employee_id, 'orderId', request_row."orderId",
        'amountTnd', request_row."amountTnd", 'balanceTnd', current_balance, 'replayed', true
      );
    END IF;
    RAISE EXCEPTION 'ALREADY_PAID';
  END IF;
  IF request_row."status" = 'expired' OR (request_row."status" = 'pending' AND request_row."expiresAt" < now()) THEN
    RAISE EXCEPTION 'REQUEST_EXPIRED';
  END IF;
  IF request_row."status" <> 'pending' THEN RAISE EXCEPTION 'REQUEST_CANCELLED'; END IF;
  IF p_user_id = employee_id THEN RAISE EXCEPTION 'CANNOT_PAY_SELF'; END IF;

  IF request_row."orderId" IS NOT NULL THEN
    SELECT * INTO order_row FROM public."Order" WHERE "id" = request_row."orderId" FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
    IF order_row."status"::text = 'cancelled' THEN RAISE EXCEPTION 'ORDER_CANCELLED'; END IF;
    -- The amount shown to the customer must be exactly the order total.
    IF order_row."totalTnd" <> request_row."amountTnd" THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;
    SELECT * INTO payment_row FROM public."Payment"
    WHERE "orderId" = order_row."id" ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
    IF payment_row."status"::text <> 'pending' THEN RAISE EXCEPTION 'ALREADY_PAID'; END IF;

    new_balance := public.wallet_apply_ref(
      p_user_id, -order_row."totalTnd", 'order_payment',
      order_row."orderNumber", order_row."id", NULL, p_user_id, request_row."id"
    );
    UPDATE public."Payment"
    SET "status" = 'paid', "collectedMethod" = 'wallet', "collectedAt" = now(),
        "collectedByUserId" = employee_id, "updatedAt" = now()
    WHERE "id" = payment_row."id";
  ELSE
    new_balance := public.wallet_apply_ref(
      p_user_id, -request_row."amountTnd", 'pos_payment',
      COALESCE(NULLIF(request_row."description", ''), 'Achat MARCHA'), NULL, NULL, p_user_id, request_row."id"
    );
  END IF;

  UPDATE public."PaymentRequest"
  SET "status" = 'paid', "paidByUserId" = p_user_id, "paidAt" = now()
  WHERE "id" = request_row."id";

  RETURN jsonb_build_object(
    'requestId', request_row."id", 'employeeUserId', employee_id, 'orderId', request_row."orderId",
    'amountTnd', request_row."amountTnd", 'balanceTnd', new_balance, 'replayed', false
  );
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'ALREADY_PAID';
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Refund a QR sale (not linked to an order; orders are refunded by cancelling)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_payment_request(p_request_id text, p_actor text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  request_row public."PaymentRequest"%ROWTYPE;
  new_balance numeric;
BEGIN
  SELECT * INTO request_row FROM public."PaymentRequest" WHERE "id" = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF request_row."status" <> 'paid' THEN RAISE EXCEPTION 'REQUEST_NOT_PAID'; END IF;
  IF request_row."orderId" IS NOT NULL THEN RAISE EXCEPTION 'REFUND_ORDER_BY_CANCELLING'; END IF;
  IF request_row."refundedAt" IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_REFUNDED'; END IF;

  new_balance := public.wallet_apply_ref(
    request_row."paidByUserId", request_row."amountTnd", 'pos_refund',
    COALESCE(NULLIF(request_row."description", ''), 'Achat MARCHA'), NULL, NULL, p_actor, request_row."id"
  );
  UPDATE public."PaymentRequest" SET "refundedAt" = now(), "refundedByUserId" = p_actor WHERE "id" = request_row."id";
  RETURN jsonb_build_object(
    'requestId', request_row."id", 'customerUserId', request_row."paidByUserId",
    'employeeUserId', request_row."employeeUserId", 'amountTnd', request_row."amountTnd", 'balanceTnd', new_balance
  );
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'ALREADY_REFUNDED';
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Financial summary for the admin dashboard (Tunis time zone)
-- ---------------------------------------------------------------------------
-- Keeps real money (cash, card terminal, recharge codes sold) separate from
-- virtual MARCHA credit (bonus, credit spent, refunds).
CREATE OR REPLACE FUNCTION public.finance_summary(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result jsonb;
BEGIN
  WITH wallet AS (
    SELECT "type", "amountTnd", "createdAt" FROM public."WalletTransaction"
    WHERE "createdAt" >= p_from AND "createdAt" < p_to
  ),
  collected AS (
    SELECT "collectedMethod", "amountTnd", "collectedAt" FROM public."Payment"
    WHERE "status"::text = 'paid' AND "collectedAt" >= p_from AND "collectedAt" < p_to
  ),
  requests AS (
    SELECT "orderId", "amountTnd", "paidAt", "refundedAt" FROM public."PaymentRequest"
    WHERE "status" = 'paid' AND "paidAt" >= p_from AND "paidAt" < p_to
  ),
  days AS (
    SELECT generate_series(
      date_trunc('day', p_from AT TIME ZONE 'Africa/Tunis'),
      date_trunc('day', (p_to - interval '1 second') AT TIME ZONE 'Africa/Tunis'),
      interval '1 day'
    )::date AS day
  )
  SELECT jsonb_build_object(
    'realMoney', jsonb_build_object(
      'cashTnd', COALESCE((SELECT sum("amountTnd") FROM collected WHERE "collectedMethod" = 'cash'), 0),
      'cardTnd', COALESCE((SELECT sum("amountTnd") FROM collected WHERE "collectedMethod" = 'card'), 0),
      'rechargeCodesSoldTnd', COALESCE((SELECT sum("amountTnd") FROM wallet WHERE "type" = 'recharge_code'), 0)
    ),
    'credit', jsonb_build_object(
      'bonusIssuedTnd', COALESCE((SELECT sum("amountTnd") FROM wallet WHERE "type" = 'signup_bonus'), 0),
      'rechargedTnd', COALESCE((SELECT sum("amountTnd") FROM wallet WHERE "type" = 'recharge_code'), 0),
      'spentOnOrdersTnd', COALESCE((SELECT -sum("amountTnd") FROM wallet WHERE "type" = 'order_payment'), 0),
      'spentAtPosTnd', COALESCE((SELECT -sum("amountTnd") FROM wallet WHERE "type" = 'pos_payment'), 0),
      'refundedTnd', COALESCE((SELECT sum("amountTnd") FROM wallet WHERE "type" IN ('order_refund', 'pos_refund')), 0),
      'outstandingTnd', COALESCE((SELECT sum("walletBalanceTnd") FROM public."User"), 0)
    ),
    'qr', jsonb_build_object(
      'count', (SELECT count(*) FROM requests),
      'totalTnd', COALESCE((SELECT sum("amountTnd") FROM requests), 0),
      'orderCount', (SELECT count(*) FROM requests WHERE "orderId" IS NOT NULL),
      'posCount', (SELECT count(*) FROM requests WHERE "orderId" IS NULL),
      'refundedCount', (SELECT count(*) FROM requests WHERE "refundedAt" IS NOT NULL)
    ),
    'rechargeCodes', jsonb_build_object(
      'unusedCount', (SELECT count(*) FROM public."RechargeCode" WHERE "status" = 'active'),
      'unusedTnd', COALESCE((SELECT sum("amountTnd") FROM public."RechargeCode" WHERE "status" = 'active'), 0)
    ),
    'daily', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'day', d.day,
        'cashTnd', COALESCE((SELECT sum("amountTnd") FROM collected c WHERE c."collectedMethod" = 'cash' AND (c."collectedAt" AT TIME ZONE 'Africa/Tunis')::date = d.day), 0),
        'cardTnd', COALESCE((SELECT sum("amountTnd") FROM collected c WHERE c."collectedMethod" = 'card' AND (c."collectedAt" AT TIME ZONE 'Africa/Tunis')::date = d.day), 0),
        'creditSpentTnd', COALESCE((SELECT -sum("amountTnd") FROM wallet w WHERE w."type" IN ('order_payment', 'pos_payment') AND (w."createdAt" AT TIME ZONE 'Africa/Tunis')::date = d.day), 0),
        'rechargedTnd', COALESCE((SELECT sum("amountTnd") FROM wallet w WHERE w."type" = 'recharge_code' AND (w."createdAt" AT TIME ZONE 'Africa/Tunis')::date = d.day), 0)
      ) ORDER BY d.day)
      FROM days d
    ), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.wallet_apply_ref(text, numeric, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wallet_apply(text, numeric, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pay_payment_request(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_payment_request(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finance_summary(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wallet_apply_ref(text, numeric, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_apply(text, numeric, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.pay_payment_request(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_payment_request(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.finance_summary(timestamptz, timestamptz) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Rollback (manual, only if needed; keeps all existing data):
--   DROP FUNCTION public.finance_summary(timestamptz, timestamptz);
--   DROP FUNCTION public.refund_payment_request(text, text);
--   DROP TABLE public."Notification";
--   ALTER TABLE public."Order" DROP COLUMN "assignedEmployeeId";
--   Re-run 20261220180000_employee_pay_points.sql to restore the previous
--   pay_payment_request. Keep wallet_apply_ref and the new columns: existing
--   wallet rows may reference them.
-- ---------------------------------------------------------------------------
