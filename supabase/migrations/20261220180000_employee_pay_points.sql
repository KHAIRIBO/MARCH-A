-- Each employee has a fixed payment QR code / NFC link (/payer/e/<token>).
-- The employee enters an amount (or picks an order); the customer scans or taps,
-- sees the amount and pays from their MARCHA credit.

CREATE TABLE IF NOT EXISTS public."EmployeePayPoint" (
  "employeeUserId" text PRIMARY KEY REFERENCES public."User" ("id") ON DELETE CASCADE,
  "token" text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public."PaymentRequest" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "employeeUserId" text NOT NULL REFERENCES public."User" ("id") ON DELETE CASCADE,
  "amountTnd" numeric(12,3) NOT NULL CHECK ("amountTnd" > 0),
  "description" text,
  "orderId" text REFERENCES public."Order" ("id") ON DELETE SET NULL,
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'paid', 'cancelled')),
  "paidByUserId" text,
  "paidAt" timestamptz,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
-- One open amount per employee: the customer who scans always sees the right one.
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentRequest_one_pending_per_employee"
  ON public."PaymentRequest" ("employeeUserId") WHERE "status" = 'pending';
CREATE INDEX IF NOT EXISTS "PaymentRequest_employee_createdAt_idx"
  ON public."PaymentRequest" ("employeeUserId", "createdAt" DESC);

ALTER TABLE public."EmployeePayPoint" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PaymentRequest" ENABLE ROW LEVEL SECURITY;

-- New credit movement type for sales not linked to an online order.
ALTER TABLE public."WalletTransaction" DROP CONSTRAINT IF EXISTS "WalletTransaction_type_check";
ALTER TABLE public."WalletTransaction"
  ADD CONSTRAINT "WalletTransaction_type_check"
  CHECK ("type" IN ('signup_bonus', 'recharge_code', 'order_payment', 'order_refund', 'pos_payment'));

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
BEGIN
  SELECT "employeeUserId" INTO employee_id FROM public."EmployeePayPoint" WHERE "token" = p_pay_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAY_POINT_NOT_FOUND'; END IF;

  SELECT * INTO request_row FROM public."PaymentRequest"
  WHERE "id" = p_request_id AND "employeeUserId" = employee_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  IF request_row."status" = 'paid' THEN RAISE EXCEPTION 'ALREADY_PAID'; END IF;
  IF request_row."status" <> 'pending' THEN RAISE EXCEPTION 'REQUEST_CANCELLED'; END IF;
  IF request_row."expiresAt" < now() THEN RAISE EXCEPTION 'REQUEST_EXPIRED'; END IF;
  IF p_user_id = employee_id THEN RAISE EXCEPTION 'CANNOT_PAY_SELF'; END IF;

  IF request_row."orderId" IS NOT NULL THEN
    SELECT * INTO order_row FROM public."Order" WHERE "id" = request_row."orderId" FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
    IF order_row."status"::text = 'cancelled' THEN RAISE EXCEPTION 'ORDER_CANCELLED'; END IF;
    SELECT * INTO payment_row FROM public."Payment"
    WHERE "orderId" = order_row."id" ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
    IF payment_row."status"::text <> 'pending' THEN RAISE EXCEPTION 'ALREADY_PAID'; END IF;

    new_balance := public.wallet_apply(
      p_user_id, -order_row."totalTnd", 'order_payment',
      order_row."orderNumber", order_row."id", NULL, p_user_id
    );
    UPDATE public."Payment"
    SET "status" = 'paid', "collectedMethod" = 'wallet', "collectedAt" = now(),
        "collectedByUserId" = employee_id, "updatedAt" = now()
    WHERE "id" = payment_row."id";
  ELSE
    new_balance := public.wallet_apply(
      p_user_id, -request_row."amountTnd", 'pos_payment',
      COALESCE(NULLIF(request_row."description", ''), 'Achat MARCHA'), NULL, NULL, p_user_id
    );
  END IF;

  UPDATE public."PaymentRequest"
  SET "status" = 'paid', "paidByUserId" = p_user_id, "paidAt" = now()
  WHERE "id" = request_row."id";

  RETURN jsonb_build_object(
    'requestId', request_row."id",
    'employeeUserId', employee_id,
    'orderId', request_row."orderId",
    'amountTnd', request_row."amountTnd",
    'balanceTnd', new_balance
  );
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'ALREADY_PAID';
END;
$$;

REVOKE ALL ON FUNCTION public.pay_payment_request(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_payment_request(text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
