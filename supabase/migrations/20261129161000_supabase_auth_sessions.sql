ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS "authUserId" uuid;

ALTER TABLE public."User"
  ALTER COLUMN "passwordHash" DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "User_authUserId_unique_idx"
  ON public."User" ("authUserId")
  WHERE "authUserId" IS NOT NULL;

NOTIFY pgrst, 'reload schema';
