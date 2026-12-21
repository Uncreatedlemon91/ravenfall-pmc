"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { flushNotices } from "@/lib/notifier";
import { createClient } from "@/lib/supabase/server";

const uuid = /^[0-9a-f-]{36}$/i;

async function rpc(fn: string, args: Record<string, unknown>, done: (result: unknown) => string, orbat = false): Promise<ActionState> {
  const supabase = await createClient();
  if (!supabase) return { error: "Not connected." };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { error: friendlyError(error) };
  if (orbat) updateTag("orbat");
  // Post any record-change notices this queued (promotions, slots…).
  after(flushNotices);
  refresh();
  return { done: done(data) };
}

const proposedOrApproved = (what: string) => (status: unknown) =>
  status === "approved" ? `${what} approved.` : `${what} proposed. An admin will review it.`;

export async function proposeQual(_s: ActionState, fd: FormData): Promise<ActionState> {
  const member = String(fd.get("member_id"));
  const qual = Number(fd.get("qualification_id"));
  if (!uuid.test(member) || !qual) return { error: "Choose a qualification." };
  return rpc("propose_qual", { p_member_id: member, p_qualification_id: qual }, proposedOrApproved("Qualification"));
}

export async function proposeAward(_s: ActionState, fd: FormData): Promise<ActionState> {
  const member = String(fd.get("member_id"));
  const award = Number(fd.get("award_id"));
  const citation = String(fd.get("citation") ?? "").trim();
  if (!uuid.test(member) || !award) return { error: "Choose an award." };
  return rpc("propose_award", { p_member_id: member, p_award_id: award, p_citation: citation }, proposedOrApproved("Award"));
}

export async function proposePromotion(_s: ActionState, fd: FormData): Promise<ActionState> {
  const member = String(fd.get("member_id"));
  const rank = Number(fd.get("rank_id"));
  if (!uuid.test(member) || !rank) return { error: "Choose a rank." };
  return rpc("propose_promotion", { p_member_id: member, p_to_rank_id: rank }, proposedOrApproved("Rank change"), true);
}

export async function revokeQual(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("member_qual_id"));
  if (!id) return { error: "Invalid request." };
  return rpc("revoke_qual", { p_member_qual_id: id }, () => "Qualification revoked.");
}

export async function setMemberAdmin(_s: ActionState, fd: FormData): Promise<ActionState> {
  const member = String(fd.get("member_id"));
  const tier = String(fd.get("tier"));
  const status = String(fd.get("status"));
  if (!uuid.test(member)) return { error: "Invalid request." };
  return rpc("set_member_admin", { p_member_id: member, p_tier: tier, p_status: status }, () => "Saved.", true);
}

export async function addNote(_s: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const member = String(fd.get("member_id"));
  const body = String(fd.get("body") ?? "").trim();
  const severity = Number(fd.get("severity") ?? 1);
  if (!supabase || !uuid.test(member)) return { error: "Invalid request." };
  if (body.length < 3) return { error: "Write the note first." };
  if (body.length > 2000) return { error: "Keep notes under 2000 characters." };
  const { error } = await supabase
    .from("notes")
    .insert({ member_id: member, body, severity: [1, 2, 3].includes(severity) ? severity : 1 });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "Note saved." };
}

export async function deleteNote(_s: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const id = Number(fd.get("note_id"));
  if (!supabase || !id) return { error: "Invalid request." };
  const { error, count } = await supabase.from("notes").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  if (!count) return { error: "Only the author or an admin can delete this note." };
  refresh();
  return { done: "Note deleted." };
}

export async function setMentor(_s: ActionState, fd: FormData): Promise<ActionState> {
  const member = String(fd.get("member_id"));
  const mentor = String(fd.get("mentor_id") ?? "");
  if (!uuid.test(member) || (mentor && !uuid.test(mentor))) return { error: "Invalid request." };
  return rpc("set_mentor", { p_member_id: member, p_mentor_id: mentor || null }, () => (mentor ? "Mentor assigned." : "Mentor removed."));
}
