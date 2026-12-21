"use server";

import { refresh } from "next/cache";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

export async function postSquadNote(_s: ActionState, fd: FormData): Promise<ActionState> {
  const unit = Number(fd.get("unit_id")) || 0;
  const body = String(fd.get("body") ?? "").trim();
  if (!unit) return { error: "Invalid request." };
  if (body.length < 2) return { error: "Write a note first." };
  if (body.length > 1000) return { error: "Keep notes under 1000 characters." };
  const supabase = await createClient();
  if (!supabase) return { error: "Not connected." };
  const { error } = await supabase.rpc("post_squad_note", { p_unit_id: unit, p_body: body });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "Posted. The squad has been notified." };
}

export async function deleteSquadNote(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("note_id")) || 0;
  if (!id) return { error: "Invalid request." };
  const supabase = await createClient();
  if (!supabase) return { error: "Not connected." };
  const { error } = await supabase.rpc("delete_squad_note", { p_id: id });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "Note removed." };
}
