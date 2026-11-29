import { createClient } from "@supabase/supabase-js";
import { config } from "./config.js";

export function createSupabaseAuthClient() {
  return createClient(config.SUPABASE_URL, config.SUPABASE_AUTH_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}
