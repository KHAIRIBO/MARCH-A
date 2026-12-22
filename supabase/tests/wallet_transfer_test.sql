-- MARCHA wallet transfer tests. Safe to run in the Supabase SQL editor:
-- everything runs inside one transaction that is ROLLED BACK at the end,
-- so no test user, transfer or balance change is kept. Real customers are
-- never touched: the script only uses accounts it creates itself.
--
-- Expected result: 14 "PASS ..." notices and no error.
-- Requires migrations up to 20261222120000_wallet_transfers.sql.

BEGIN;

DO $$
DECLARE
  alice text := 'test-trf-alice-' || gen_random_uuid()::text;
  bob text := 'test-trf-bob-' || gen_random_uuid()::text;
  carol text := 'test-trf-carol-' || gen_random_uuid()::text;
  request_one text := gen_random_uuid()::text;
  result jsonb;
  balance numeric;
  failed boolean;
  finance_before jsonb;
  finance_after jsonb;
  account text;
BEGIN
  -- Receive tokens are inserted directly; wallet_transfer receives the SHA-256 hash, as the server sends it.
  INSERT INTO public."User" ("id", "email", "firstName", "lastName", "isActive", "createdAt", "updatedAt")
  VALUES
    (alice, alice || '@test.invalid', 'Alice', 'Test', true, now(), now()),
    (bob, bob || '@test.invalid', 'Bob', 'Test', true, now(), now()),
    (carol, carol || '@test.invalid', 'Carol', 'Test', true, now(), now());
  PERFORM public.wallet_apply(alice, 200, 'signup_bonus', 'test', NULL, NULL, NULL);
  PERFORM public.wallet_apply(carol, 50, 'signup_bonus', 'test', NULL, NULL, NULL);

  -- 1. A normal transfer moves 30 TND from Alice to Bob, once, with both wallet rows linked.
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "expiresAt")
  VALUES (encode(sha256('tok-1'::bytea), 'hex'), bob, 'receive', now() + interval '2 minutes');
  finance_before := public.finance_summary(now() - interval '1 day', now() + interval '1 day');
  result := public.wallet_transfer(alice, encode(sha256('tok-1'::bytea), 'hex'), 30, 'nfc', request_one, 'Merci');
  finance_after := public.finance_summary(now() - interval '1 day', now() + interval '1 day');
  ASSERT (SELECT "walletBalanceTnd" FROM public."User" WHERE "id" = alice) = 170, 'alice should have 170';
  ASSERT (SELECT "walletBalanceTnd" FROM public."User" WHERE "id" = bob) = 30, 'bob should have 30';
  ASSERT (result->>'replayed')::boolean = false, 'first transfer is not a replay';
  ASSERT (result->>'senderBalanceTnd')::numeric = 170, 'returned balance should be 170';
  ASSERT (SELECT count(*) FROM public."WalletTransaction" WHERE "transferId" = result->>'transferId') = 2,
    'two wallet rows carry the transfer id';
  RAISE NOTICE 'PASS 1 transfer moves 30.000 TND both ways';

  -- 2. Replaying the same clientRequestId returns the first result without a second debit.
  result := public.wallet_transfer(alice, encode(sha256('tok-1'::bytea), 'hex'), 30, 'nfc', request_one, 'Merci');
  ASSERT (result->>'replayed')::boolean = true, 'second call must be a replay';
  ASSERT (SELECT "walletBalanceTnd" FROM public."User" WHERE "id" = alice) = 170, 'replay must not debit again';
  ASSERT (SELECT count(*) FROM public."WalletTransfer" WHERE "senderUserId" = alice) = 1, 'one transfer row';
  RAISE NOTICE 'PASS 2 retry is idempotent';

  -- 3. Insufficient balance is refused.
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "expiresAt")
  VALUES (encode(sha256('tok-3'::bytea), 'hex'), alice, 'receive', now() + interval '2 minutes');
  failed := false;
  BEGIN PERFORM public.wallet_transfer(bob, encode(sha256('tok-3'::bytea), 'hex'), 31, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%INSUFFICIENT_BALANCE%'; END;
  ASSERT failed AND (SELECT "walletBalanceTnd" FROM public."User" WHERE "id" = bob) = 30, 'insufficient balance refused';
  RAISE NOTICE 'PASS 3 insufficient balance is refused';

  -- 4. Sending to yourself is refused.
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "expiresAt")
  VALUES (encode(sha256('tok-4'::bytea), 'hex'), alice, 'receive', now() + interval '2 minutes');
  failed := false;
  BEGIN PERFORM public.wallet_transfer(alice, encode(sha256('tok-4'::bytea), 'hex'), 1, 'qr', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%CANNOT_SEND_SELF%'; END;
  ASSERT failed, 'self transfer refused';
  RAISE NOTICE 'PASS 4 sending to yourself is refused';

  -- 5. An expired token is refused.
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "expiresAt")
  VALUES (encode(sha256('tok-5'::bytea), 'hex'), bob, 'receive', now() - interval '1 second');
  failed := false;
  BEGIN PERFORM public.wallet_transfer(alice, encode(sha256('tok-5'::bytea), 'hex'), 1, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%TOKEN_EXPIRED%'; END;
  ASSERT failed, 'expired token refused';
  RAISE NOTICE 'PASS 5 expired token is refused';

  -- 6. A used token is refused (tok-1 was used by transfer 1).
  failed := false;
  BEGIN PERFORM public.wallet_transfer(carol, encode(sha256('tok-1'::bytea), 'hex'), 1, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%TOKEN_USED%'; END;
  ASSERT failed, 'used token refused';
  RAISE NOTICE 'PASS 6 used token is refused';

  -- 7. A lookup token issued to Alice cannot be used by Carol.
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "issuedToUserId", "expiresAt")
  VALUES (encode(sha256('tok-7'::bytea), 'hex'), bob, 'lookup', alice, now() + interval '2 minutes');
  failed := false;
  BEGIN PERFORM public.wallet_transfer(carol, encode(sha256('tok-7'::bytea), 'hex'), 1, 'account', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%TOKEN_INVALID%'; END;
  ASSERT failed, 'lookup token of another sender refused';
  RAISE NOTICE 'PASS 7 lookup token only works for the sender it was issued to';

  -- 8. A fixed requested amount must match.
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "amountTnd", "expiresAt")
  VALUES (encode(sha256('tok-8'::bytea), 'hex'), bob, 'receive', 12.5, now() + interval '2 minutes');
  failed := false;
  BEGIN PERFORM public.wallet_transfer(alice, encode(sha256('tok-8'::bytea), 'hex'), 12, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%AMOUNT_MISMATCH%'; END;
  ASSERT failed, 'amount mismatch refused';
  RAISE NOTICE 'PASS 8 fixed amount must match';

  -- 9. Daily limit: Alice (limit 100) already sent 30, sends 60 (ok), then 20 more (refused: 110 > 100).
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "expiresAt")
  VALUES (encode(sha256('tok-9a'::bytea), 'hex'), bob, 'receive', now() + interval '2 minutes'),
         (encode(sha256('tok-9b'::bytea), 'hex'), bob, 'receive', now() + interval '2 minutes');
  PERFORM public.wallet_transfer(alice, encode(sha256('tok-9a'::bytea), 'hex'), 60, 'nfc', gen_random_uuid()::text, NULL);
  failed := false;
  BEGIN PERFORM public.wallet_transfer(alice, encode(sha256('tok-9b'::bytea), 'hex'), 20, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%DAILY_LIMIT%'; END;
  ASSERT failed AND public.transfer_sent_today(alice) = 90, 'daily limit enforced, 90 sent today';
  RAISE NOTICE 'PASS 9 daily limit is enforced';

  -- 10. A limit lowered below what was already sent refuses any further send.
  UPDATE public."User" SET "transferDailyLimitTnd" = 20 WHERE "id" = alice;
  failed := false;
  BEGIN PERFORM public.wallet_transfer(alice, encode(sha256('tok-9b'::bytea), 'hex'), 1, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%DAILY_LIMIT%'; END;
  ASSERT failed, 'lowered limit refuses';
  RAISE NOTICE 'PASS 10 lowered limit refuses further sends';

  -- 11. A limit of 0 blocks sends.
  UPDATE public."User" SET "transferDailyLimitTnd" = 0 WHERE "id" = carol;
  INSERT INTO public."ReceiveToken" ("tokenHash", "userId", "kind", "expiresAt")
  VALUES (encode(sha256('tok-11'::bytea), 'hex'), bob, 'receive', now() + interval '2 minutes');
  failed := false;
  BEGIN PERFORM public.wallet_transfer(carol, encode(sha256('tok-11'::bytea), 'hex'), 1, 'nfc', gen_random_uuid()::text, NULL);
  EXCEPTION WHEN OTHERS THEN failed := SQLERRM LIKE '%TRANSFERS_DISABLED%'; END;
  ASSERT failed, 'limit 0 blocks sends';
  RAISE NOTICE 'PASS 11 limit 0 blocks sends';

  -- 12. A new account gets a valid 10-digit account number and the 100 TND default limit.
  SELECT "accountNumber" INTO account FROM public."User" WHERE "id" = bob;
  ASSERT account ~ '^[1-9][0-9]{9}$', format('account number format, got %s', account);
  ASSERT public.account_number_luhn(left(account, 9)) = right(account, 1)::int, 'Luhn check digit';
  ASSERT (SELECT "transferDailyLimitTnd" FROM public."User" WHERE "id" = bob) = 100, 'default limit 100';
  RAISE NOTICE 'PASS 12 new account gets an account number and a 100 TND limit';

  -- 13. A transfer does not change the finance summary (it is neither a sale nor cash).
  ASSERT finance_before = finance_after, 'finance_summary unchanged by a transfer';
  RAISE NOTICE 'PASS 13 finance summary is unchanged by transfers';

  -- 14. The public roles cannot call the money functions.
  ASSERT NOT has_function_privilege('anon', 'public.wallet_transfer(text, text, numeric, text, text, text)', 'EXECUTE'), 'anon cannot transfer';
  ASSERT NOT has_function_privilege('authenticated', 'public.wallet_transfer(text, text, numeric, text, text, text)', 'EXECUTE'), 'authenticated cannot transfer';
  ASSERT NOT has_function_privilege('anon', 'public.generate_account_number()', 'EXECUTE'), 'anon cannot generate numbers';
  RAISE NOTICE 'PASS 14 public roles cannot call transfer functions';
END;
$$;

ROLLBACK;
