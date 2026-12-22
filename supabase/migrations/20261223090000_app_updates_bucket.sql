-- Public bucket for the Android wallet app's updates: the APKs (releases/…) and latest.json.
-- Only the server's secret key writes to it (scripts: npm run app:publish).
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'app',
  'app',
  true,
  52428800,
  ARRAY['application/vnd.android.package-archive', 'application/json']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;
