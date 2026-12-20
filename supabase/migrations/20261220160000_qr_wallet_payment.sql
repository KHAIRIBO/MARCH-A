-- Pay an order from MARCHA credit by scanning the employee's QR code.
-- Any signed-in customer who scans the code can pay (for example a family member
-- receiving the delivery). The credit is taken from the person who pays, and a
-- later cancellation refunds that same person (refund_order_wallet uses the
-- payer recorded on the order_payment transaction).

CREATE OR REPLACE FUNCTION public.pay_order_with_wallet(p_payment_token text, p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  order_row public."Order"%ROWTYPE;
  payment_row public."Payment"%ROWTYPE;
  new_balance numeric;
BEGIN
  SELECT * INTO order_row FROM public."Order" WHERE "paymentToken" = p_payment_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF order_row."status"::text = 'cancelled' THEN RAISE EXCEPTION 'ORDER_CANCELLED'; END IF;

  SELECT * INTO payment_row FROM public."Payment"
  WHERE "orderId" = order_row."id"
  ORDER BY "createdAt" DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND'; END IF;
  IF payment_row."status"::text <> 'pending' THEN RAISE EXCEPTION 'ALREADY_PAID'; END IF;

  new_balance := public.wallet_apply(
    p_user_id, -order_row."totalTnd", 'order_payment',
    order_row."orderNumber", order_row."id", NULL, p_user_id
  );

  UPDATE public."Payment"
  SET "status" = 'paid', "collectedMethod" = 'wallet', "collectedAt" = now(),
      "collectedByUserId" = p_user_id, "updatedAt" = now()
  WHERE "id" = payment_row."id";

  RETURN jsonb_build_object(
    'orderId', order_row."id",
    'orderNumber', order_row."orderNumber",
    'amountTnd', order_row."totalTnd",
    'balanceTnd', new_balance
  );
EXCEPTION WHEN unique_violation THEN
  -- The order already has a credit payment (two taps at the same moment).
  RAISE EXCEPTION 'ALREADY_PAID';
END;
$$;

REVOKE ALL ON FUNCTION public.pay_order_with_wallet(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_order_with_wallet(text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
