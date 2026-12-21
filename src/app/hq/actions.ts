"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { notifyLeadership, siteLink } from "@/lib/discord";
import { isKind, isShop, kinds, shops } from "@/lib/staff";
import { flushNotices } from "@/lib/notifier";
import { createClient } from "@/lib/supabase/server";

const uuid = /^[0-9a-f-]{36}$/i;
const text = (fd: FormData, name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max);

export async function submitRequest(_s: ActionState, fd: FormData): Promise<ActionState> {
  const kind = String(fd.get("kind"));
  if (!isKind(kind)) return { error: "Choose what the request is about." };
  const subject = text(fd, "subject", 120);
  const details = text(fd, "details", 2000);
  if (subject.length < 3) return { error: "Give it a short title." };

  const payload: Record<string, unknown> = {};
  const field = kinds[kind].field;
  if (field === "slot") payload.slot_id = Number(fd.get("slot_id")) || null;
  if (field === "status") payload.status = String(fd.get("status") ?? "");
  if (field === "qualification") payload.qualification_id = Number(fd.get("qualification_id")) || null;

  const supabase = await createClient();
  if (!supabase) return { error: "Not connected." };
  const { data: id, error } = await supabase.rpc("submit_request", {
    p_kind: kind, p_subject: subject, p_details: details, p_payload: payload,
  });
  if (error) return { error: friendlyError(error) };

  // Tell the shop's staff in the leadership channel, pinging them by name.
  const shop = kinds[kind].shop;
  const [{ data: me }, { data: staff }] = await Promise.all([
    supabase.from("profiles").select("callsign, discord_name").eq("id", (await supabase.auth.getClaims()).data?.claims.sub ?? "").maybeSingle(),
    supabase.from("staff_assignments").select("member:profiles!staff_assignments_member_id_fkey(discord_id)").eq("shop", shop),
  ]);
  const mentions = ((staff ?? []) as unknown as { member: { discord_id: string | null } | null }[])
    .flatMap((s) => (s.member?.discord_id ? [s.member.discord_id] : []));
  after(() =>
    notifyLeadership(
      `**${shops[shop].code} request:** ${kinds[kind].label}, from ${me?.callsign ?? me?.discord_name ?? "a member"}: "${subject}". ` +
        `${mentions.map((m) => `<@${m}>`).join(" ")} ${siteLink(`/hq/requests/${id}`)}`.trim(),
      mentions,
    ),
  );
  redirect(`/hq/requests/${id}?sent=1`);
}

async function rpc(fn: string, args: Record<string, unknown>, done: (data: unknown) => string, orbat = false): Promise<ActionState> {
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

const requestId = (fd: FormData) => Number(fd.get("request_id")) || 0;

export async function withdrawRequest(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = requestId(fd);
  if (!id) return { error: "Invalid request." };
  return rpc("withdraw_request", { p_id: id }, () => "Withdrawn.");
}

export async function commentRequest(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = requestId(fd);
  const body = text(fd, "body", 2000);
  if (!id) return { error: "Invalid request." };
  if (!body) return { error: "Write something first." };
  return rpc("comment_request", { p_id: id, p_body: body, p_internal: fd.get("internal") === "on" }, () => "Posted.");
}

export async function triageRequest(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = requestId(fd);
  const action = String(fd.get("action"));
  if (!id || (action !== "claim" && action !== "escalate")) return { error: "Invalid request." };
  return rpc("triage_request", { p_id: id, p_action: action }, () => (action === "claim" ? "It's yours." : "Sent to command."));
}

export async function decideRequest(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = requestId(fd);
  const approve = fd.get("decision") === "approve";
  const note = text(fd, "note", 1000);
  if (!id) return { error: "Invalid request." };
  // Transfers and status changes move people in the ORBAT.
  return rpc("decide_request", { p_id: id, p_approve: approve, p_note: note }, (outcome) => String(outcome), true);
}

export async function setStaff(_s: ActionState, fd: FormData): Promise<ActionState> {
  const member = String(fd.get("member_id"));
  const shop = String(fd.get("shop"));
  const remove = fd.get("remove") === "1";
  if (!uuid.test(member) || !isShop(shop)) return { error: "Choose a member and a shop." };
  return rpc(
    "set_staff",
    { p_member_id: member, p_shop: shop, p_title: text(fd, "title", 40), p_remove: remove },
    () => (remove ? "Removed from staff." : "Staff updated."),
  );
}
