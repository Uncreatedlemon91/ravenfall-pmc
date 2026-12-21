import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

/**
 * Service-role client for scheduled jobs only (SUPABASE_SECRET_KEY, never
 * exposed to the browser). It bypasses Row-Level Security, so never use it
 * in code that runs for a visitor's request.
 */
export function createServiceClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !key) return null;
  return createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
