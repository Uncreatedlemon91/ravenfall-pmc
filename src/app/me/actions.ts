"use server";

import { refresh, updateTag } from "next/cache";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

async function me() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  return id ? { supabase, id } : null;
}

export async function updateProfile(_s: ActionState, fd: FormData): Promise<ActionState> {
  const session = await me();
  if (!session) return { error: "Please sign in again." };
  const callsign = String(fd.get("callsign") ?? "").trim();
  const timezone = String(fd.get("timezone") ?? "").trim();
  const bio = String(fd.get("bio") ?? "").trim();
  if (callsign && (callsign.length < 2 || callsign.length > 24)) return { error: "Callsign must be 2–24 characters." };
  if (bio.length > 1000) return { error: "Keep your bio under 1000 characters." };
  if (timezone && !Intl.supportedValuesOf("timeZone").includes(timezone) && timezone !== "UTC") {
    return { error: "Choose a time zone from the list." };
  }

  const { error } = await session.supabase
    .from("profiles")
    .update({
      callsign: callsign || null,
      timezone: timezone || null,
      bio: bio || null,
    })
    .eq("id", session.id);
  if (error) return { error: friendlyError(error) };
  updateTag("orbat");
  refresh();
  return { done: "Profile saved." };
}

export async function addLeave(_s: ActionState, fd: FormData): Promise<ActionState> {
  const session = await me();
  if (!session) return { error: "Please sign in again." };
  const starts = String(fd.get("starts_on") ?? "");
  const ends = String(fd.get("ends_on") ?? "");
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!date.test(starts) || !date.test(ends)) return { error: "Choose start and end dates." };
  if (ends < starts) return { error: "The end date is before the start date." };

  const { error } = await session.supabase
    .from("leaves")
    .insert({ member_id: session.id, starts_on: starts, ends_on: ends, reason: reason || null });
  if (error) return { error: friendlyError(error) };
  updateTag("orbat");
  refresh();
  return { done: "Leave logged. Leadership can see it." };
}

export async function deleteLeave(_s: ActionState, fd: FormData): Promise<ActionState> {
  const session = await me();
  const id = Number(fd.get("leave_id"));
  if (!session || !id) return { error: "Invalid request." };
  const { error } = await session.supabase.from("leaves").delete().eq("id", id).eq("member_id", session.id);
  if (error) return { error: friendlyError(error) };
  updateTag("orbat");
  refresh();
  return { done: "Removed." };
}

export async function saveAvailability(_s: ActionState, fd: FormData): Promise<ActionState> {
  const session = await me();
  if (!session) return { error: "Please sign in again." };
  let hours: unknown;
  try {
    hours = JSON.parse(String(fd.get("hours") ?? "[]"));
  } catch {
    return { error: "Invalid request." };
  }
  if (!Array.isArray(hours) || hours.length > 168 || !hours.every((h) => Number.isInteger(h) && h >= 0 && h <= 167)) {
    return { error: "Invalid request." };
  }
  const { error } = await session.supabase
    .from("availability")
    .upsert({ member_id: session.id, hours: [...new Set(hours as number[])], updated_at: new Date().toISOString() });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "Availability saved." };
}

export async function markArticleRead(_s: ActionState, fd: FormData): Promise<ActionState> {
  const session = await me();
  const article = Number(fd.get("article_id"));
  if (!session || !article) return { error: "Invalid request." };
  const { error } = await session.supabase
    .from("article_reads")
    .upsert({ member_id: session.id, article_id: article }, { onConflict: "member_id,article_id", ignoreDuplicates: true });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "Marked as read." };
}

export async function resetCalendarLink(): Promise<ActionState> {
  const session = await me();
  if (!session) return { error: "Please sign in again." };
  const { error } = await session.supabase.rpc("my_calendar_token", { p_reset: true });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "New link made. The old one has stopped working." };
}
