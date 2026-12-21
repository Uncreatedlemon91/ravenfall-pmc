import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

/**
 * Service-role client (SUPABASE_SECRET_KEY, never exposed to the browser)
 * for scheduled jobs and for sending queued Discord notices. It bypasses
 * Row-Level Security, so never use it to read or write data on a visitor's
 * behalf: the notice sender only claims notices the database queued.
 */
export function createServiceClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !key) return null;
  return createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
