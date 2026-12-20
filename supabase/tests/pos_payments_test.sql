-- MARCHA POS payment tests. Safe to run in the Supabase SQL editor:
-- everything runs inside one transaction that is ROLLED BACK at the end,
-- so no test user, payment or balance change is kept. Real customers are
-- never touched: the script only uses accounts it creates itself.
--
-- Expected result: a list of "PASS ..." notices and no error.
-- Requires migrations up to 20261220200000_pos_security_finance.sql.

BEGIN;

DO $$
DECLARE
  employee_id text := 'test-pos-employee-' || gen_random_uuid()::text;
  customer_id text := 'test-pos-customer-' || gen_random_uuid()::text;
  other_id text := 'test-pos-other-' || gen_random_uuid()::text;
  employee_role text;
  pay_token text := 'testtoken' || replace(gen_random_uuid()::text, '-', '');
  request_id text;
  result jsonb;
  balance numeric;
  failed boolean;
BEGIN
  SELECT "id" INTO employee_role FROM public."Role" WHERE "name" = 'employee';
  IF employee_role IS NULL THEN RAISE EXCEPTION 'employee role missing'; END IF;

  INSERT INTO public."User" ("id", "email", "firstName", "lastName", "isActive", "createdAt", "updatedAt")
  VALUES
    (employee_id, employee_id || '@test.invalid', 'Test', 'Employe', true, now(), now()),
    (customer_id, customer_id || '@test.invalid', 'Test', 'Client', true, now(), now()),
    (other_id, other_id || '@test.invalid', 'Test', 'Autre', true, now(), now());
  INSERT INTO public."UserRole" ("userId", "roleId") VALUES (employee_id, employee_role);
  INSERT INTO public."EmployeePayPoint" ("employeeUserId", "token") VALUES (employee_id, pay_token);
  PERFORM public.wallet_apply(customer_id, 50, 'signup_bonus', 'test', NULL, NULL, NULL);

  -- 1. A normal payment debits the customer once and links the wallet row to the request.
  INSERT INTO public."PaymentRequest" ("employeeUserId", "amountTnd", "description", "expiresAt")
  VALUES (employee_id, 10, 'Test', now() + interval '15 minutes') RETURNING "id" INTO request_id;
  result := public.pay_payment_request(request_id, pay_token, customer_id);
  SELECT "walletBalanceTnd" INTO balance FROM public."User" WHERE "id" = customer_id;
  ASSERT balance = 40, format('balance after payment should be 40, got %s', balance);
  ASSERT (result->>'replayed')::boolean = false, 'first payment must not be a replay';
  ASSERT (SELECT count(*) FROM public."WalletTransaction" WHERE "paymentRequestId" = request_id AND "type" = 'pos_payment') = 1,
    'exactly one pos_payment row';
  RAISE NOTICE 'PASS 1 payment debits 10.000 TND once';

  -- 2. Paying again (double tap / network retry) returns the first result without a second debit.
  result := public.pay_payment_request(request_id, pay_token, customer_id);
  SELECT "walletBalanceTnd" INTO balance FROM public."User" WHERE "id" = customer_id;
  ASSERT (result->>'replayed')::boolean = true, 'second call must be a replay';
  ASSERT balance = 40, 'replay must not debit again';
  RAISE NOTICE 'PASS 2 retry is idempotent';

  -- 3. Another customer cannot pay a request that is already paid.
  PERFORM public.wallet_apply(other_id, 50, 'signup_bonus', 'test', NULL, NULL, NULL);
  failed := false;
  BEGIN PERFORM public.pay_payment_request(request_id, pay_token, other_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%ALREADY_PAID%'; END;
  ASSERT failed, 'second payer must get ALREADY_PAID';
  RAISE NOTICE 'PASS 3 a paid request cannot be paid by someone else';

  -- 4. Insufficient balance is refused and the balance never goes negative.
  INSERT INTO public."PaymentRequest" ("employeeUserId", "amountTnd", "expiresAt")
  VALUES (employee_id, 100, now() + interval '15 minutes') RETURNING "id" INTO request_id;
  failed := false;
  BEGIN PERFORM public.pay_payment_request(request_id, pay_token, customer_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%INSUFFICIENT_BALANCE%'; END;
  SELECT "walletBalanceTnd" INTO balance FROM public."User" WHERE "id" = customer_id;
  ASSERT failed AND balance = 40, 'insufficient balance must be refused without debit';
  UPDATE public."PaymentRequest" SET "status" = 'cancelled' WHERE "id" = request_id;
  RAISE NOTICE 'PASS 4 insufficient balance is refused';

  -- 5. An expired request cannot be paid.
  INSERT INTO public."PaymentRequest" ("employeeUserId", "amountTnd", "expiresAt")
  VALUES (employee_id, 5, now() - interval '1 minute') RETURNING "id" INTO request_id;
  failed := false;
  BEGIN PERFORM public.pay_payment_request(request_id, pay_token, customer_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%REQUEST_EXPIRED%'; END;
  ASSERT failed, 'expired request must be refused';
  UPDATE public."PaymentRequest" SET "status" = 'expired' WHERE "id" = request_id;
  RAISE NOTICE 'PASS 5 expired request is refused';

  -- 6. An employee cannot pay their own request.
  INSERT INTO public."PaymentRequest" ("employeeUserId", "amountTnd", "expiresAt")
  VALUES (employee_id, 5, now() + interval '15 minutes') RETURNING "id" INTO request_id;
  failed := false;
  BEGIN PERFORM public.pay_payment_request(request_id, pay_token, employee_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%CANNOT_PAY_SELF%'; END;
  ASSERT failed, 'self payment must be refused';
  RAISE NOTICE 'PASS 6 self payment is refused';

  -- 7. A deactivated employee's QR code stops working.
  UPDATE public."User" SET "isActive" = false WHERE "id" = employee_id;
  failed := false;
  BEGIN PERFORM public.pay_payment_request(request_id, pay_token, customer_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%PAY_POINT_INACTIVE%'; END;
  ASSERT failed, 'inactive employee must be refused';
  UPDATE public."User" SET "isActive" = true WHERE "id" = employee_id;
  UPDATE public."PaymentRequest" SET "status" = 'cancelled' WHERE "id" = request_id;
  RAISE NOTICE 'PASS 7 deactivated employee QR is refused';

  -- 8. A wrong QR token is refused.
  failed := false;
  BEGIN PERFORM public.pay_payment_request(request_id, 'not-a-real-token', customer_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%PAY_POINT_NOT_FOUND%'; END;
  ASSERT failed, 'unknown token must be refused';
  RAISE NOTICE 'PASS 8 unknown QR token is refused';

  -- 9. Refund returns the credit exactly once.
  SELECT "id" INTO request_id FROM public."PaymentRequest"
  WHERE "employeeUserId" = employee_id AND "status" = 'paid' LIMIT 1;
  PERFORM public.refund_payment_request(request_id, employee_id);
  SELECT "walletBalanceTnd" INTO balance FROM public."User" WHERE "id" = customer_id;
  ASSERT balance = 50, format('balance after refund should be 50, got %s', balance);
  failed := false;
  BEGIN PERFORM public.refund_payment_request(request_id, employee_id);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%ALREADY_REFUNDED%'; END;
  ASSERT failed, 'second refund must be refused';
  RAISE NOTICE 'PASS 9 refund is applied once';

  -- 10. Only one pending request per employee.
  INSERT INTO public."PaymentRequest" ("employeeUserId", "amountTnd", "expiresAt")
  VALUES (employee_id, 1, now() + interval '15 minutes');
  failed := false;
  BEGIN
    INSERT INTO public."PaymentRequest" ("employeeUserId", "amountTnd", "expiresAt")
    VALUES (employee_id, 2, now() + interval '15 minutes');
  EXCEPTION WHEN unique_violation THEN failed := true; END;
  ASSERT failed, 'second pending request must be refused';
  RAISE NOTICE 'PASS 10 one pending request per employee';

  -- 11. The finance report counts the QR sale as credit, not as real money.
  result := public.finance_summary(now() - interval '1 hour', now() + interval '1 hour');
  ASSERT (result->'credit'->>'spentAtPosTnd')::numeric >= 10, 'credit spent at POS must include the test sale';
  RAISE NOTICE 'PASS 11 finance report separates credit from real money';
END $$;

ROLLBACK;
