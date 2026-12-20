-- MARCHA: keep an encrypted copy of NEW recharge codes so an admin can show them again.
-- Additive only. Codes created before this stay hash-only (only their last 4 characters exist).
-- The value is AES-256-GCM encrypted by the server with RECHARGE_CODE_KEY; the key is never in the database.
ALTER TABLE public."RechargeCode" ADD COLUMN IF NOT EXISTS "codeEncrypted" text;

NOTIFY pgrst, 'reload schema';

-- Rollback (manual, only if needed; full codes of new batches are then lost for good):
--   ALTER TABLE public."RechargeCode" DROP COLUMN "codeEncrypted";
