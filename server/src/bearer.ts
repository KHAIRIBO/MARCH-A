// The mobile app sends its Supabase access token as "Authorization: Bearer <token>" instead of a cookie.

const bearerPattern = /^bearer ([A-Za-z0-9._-]{20,4096})$/i;

/** The token of an "Authorization: Bearer <token>" header, or null when there is none or it is malformed. */
export function readBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  return bearerPattern.exec(header.trim())?.[1] ?? null;
}
