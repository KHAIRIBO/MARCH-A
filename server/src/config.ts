import "dotenv/config";
import path from "node:path";
import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  VERCEL_URL: z.string().optional(),
  SUPABASE_URL: z.string().url(),
  SUPABASE_AUTH_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  UPLOAD_DIR: z.string().default("./uploads"),
  PEXELS_API_KEY: z.string().min(1).optional(),
  // Encrypts new recharge codes so an admin can show them again. Without it, codes are shown once only.
  RECHARGE_CODE_KEY: z.string().min(32).optional(),
});

const parsed = configSchema.safeParse({
  ...process.env,
  SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_AUTH_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ?? process.env.SUPABASE_PUBLISHABLE_KEY
    ?? process.env.SUPABASE_ANON_KEY,
});

if (!parsed.success) {
  const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Invalid server environment. Check these settings: ${missing}`);
}

export const config = {
  ...parsed.data,
  uploadDirectory: path.resolve(process.cwd(), parsed.data.UPLOAD_DIR),
  isProduction: parsed.data.NODE_ENV === "production",
};
