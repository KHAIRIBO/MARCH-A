import "dotenv/config";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  UPLOAD_DIR: z.string().default("./uploads"),
});

if (process.env.NODE_ENV === "production" && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET must be set to a random value of at least 32 characters in production.");
}

const parsed = configSchema.safeParse({
  ...process.env,
  SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET ?? randomBytes(32).toString("hex"),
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
