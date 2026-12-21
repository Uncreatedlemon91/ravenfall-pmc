"use server";

import { refresh } from "next/cache";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

export async function markAllRead(): Promise<ActionState> {
  const supabase = await createClient();
  if (!supabase) return { error: "Not connected." };
  const { error } = await supabase.rpc("mark_notices_read", { p_ids: null });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "All caught up." };
}
