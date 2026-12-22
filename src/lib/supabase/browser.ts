"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseKey, supabaseUrl } from "./config";

let client: SupabaseClient | null = null;

/**
 * Supabase client in the browser, acting as the signed-in member (it reads
 * the same session cookie as the server). One per tab, so realtime shares
 * a single connection.
 */
export function browserClient() {
  client ??= createBrowserClient(supabaseUrl, supabaseKey);
  return client;
}
