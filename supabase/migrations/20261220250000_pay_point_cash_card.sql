-- MARCHA: a customer without enough MARCHA credit can pay the employee in cash
-- or by bank card on the terminal. The customer only tells which (customerChoice);
-- the employee confirms the money was received (collectedMethod).
-- Additive only: no data is changed or deleted. Rollback notes at the end.

ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "collectedMethod" text;
ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "collectedByUserId" text;
ALTER TABLE public."PaymentRequest" ADD COLUMN IF NOT EXISTS "customerChoice" text;
ALTER TABLE public."PaymentRequest" DROP CONSTRAINT IF EXISTS "PaymentRequest_collectedMethod_check";
ALTER TABLE public."PaymentRequest" ADD CONSTRAINT "PaymentRequest_collectedMethod_check"
  CHECK ("collectedMethod" IS NULL OR "collectedMethod" IN ('wallet', 'cash', 'card'));
ALTER TABLE public."PaymentRequest" DROP CONSTRAINT IF EXISTS "PaymentRequest_customerChoice_check";
ALTER TABLE public."PaymentRequest" ADD CONSTRAINT "PaymentRequest_customerChoice_check"
  CHECK ("customerChoice" IS NULL OR "customerChoice" IN ('cash', 'card'));
-- Paid requests without collectedMethod were paid with MARCHA credit (wallet).

-- The employee confirms cash or card for their own open amount.
-- p_employee_id comes from the signed-in session on the server.
CREATE OR REPLACE FUNCTION public.employee_collect_payment_request(
  p_request_id text,
  p_employee_id text,
  p_method text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  request_row public."PaymentRequest"%ROWTYPE;
  payment_id text;
BEGIN
  IF p_method NOT IN ('cash', 'card') THEN RAISE EXCEPTION 'INVALID_METHOD'; END IF;

  SELECT * INTO request_row FROM public."PaymentRequest"
  WHERE "id" = p_request_id AND "employeeUserId" = p_employee_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
  -- Cash handed over just after the 15 minutes is still real money: expired is accepted.
  IF request_row."status" NOT IN ('pending', 'expired') THEN RAISE EXCEPTION 'REQUEST_NOT_PENDING'; END IF;

  IF request_row."orderId" IS NOT NULL THEN
    UPDATE public."Payment"
    SET "status" = 'paid', "collectedMethod" = p_method, "collectedAt" = now(),
        "collectedByUserId" = p_employee_id, "updatedAt" = now()
    WHERE "orderId" = request_row."orderId" AND "status"::text = 'pending'
    RETURNING "id" INTO payment_id;
    IF payment_id IS NULL THEN RAISE EXCEPTION 'ALREADY_PAID'; END IF;
  END IF;

  UPDATE public."PaymentRequest"
  SET "status" = 'paid', "paidAt" = now(), "collectedMethod" = p_method, "collectedByUserId" = p_employee_id
  WHERE "id" = request_row."id";

  RETURN jsonb_build_object(
    'requestId', request_row."id",
    'orderId', request_row."orderId",
    'paymentId', payment_id,
    'amountTnd', request_row."amountTnd",
    'method', p_method
  );
END;
$$;

REVOKE ALL ON FUNCTION public.employee_collect_payment_request(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employee_collect_payment_request(text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Rollback (manual, only if needed):
--   DROP FUNCTION public.employee_collect_payment_request(text, text, text);
--   Keep the three new columns: they record how real money was collected.
-- ---------------------------------------------------------------------------
