-- Employee accounts that collect payment on delivery, with a QR / NFC receipt link.

INSERT INTO public."Role" ("id", "name", "createdAt", "updatedAt")
VALUES (gen_random_uuid()::text, 'employee', now(), now())
ON CONFLICT ("name") DO NOTHING;

-- Random, unguessable token used in the public receipt link /payer/<token>.
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "paymentToken" text;
CREATE UNIQUE INDEX IF NOT EXISTS "Order_paymentToken_key" ON public."Order" ("paymentToken");

-- Who collected the money, how, and when.
ALTER TABLE public."Payment" ADD COLUMN IF NOT EXISTS "collectedMethod" text;
ALTER TABLE public."Payment" ADD COLUMN IF NOT EXISTS "collectedAt" timestamptz;
ALTER TABLE public."Payment" ADD COLUMN IF NOT EXISTS "collectedByUserId" text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Payment_collectedMethod_check'
  ) THEN
    ALTER TABLE public."Payment"
      ADD CONSTRAINT "Payment_collectedMethod_check"
      CHECK ("collectedMethod" IS NULL OR "collectedMethod" IN ('cash', 'card'));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
