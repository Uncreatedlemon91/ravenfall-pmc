"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { discordTime, notifyMembers, siteLink } from "@/lib/discord";
import { briefingFields, type BriefingKey } from "@/lib/ops";
import { createClient } from "@/lib/supabase/server";
import { coverFor, isWallpaper, randomWallpaper, wallpaperThumb } from "@/lib/wallpapers";

const uuid = /^[0-9a-f-]{36}$/i;
const statuses = ["draft", "published", "completed", "cancelled"] as const;

async function db() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Not connected");
  return supabase;
}

function finish(message: string): ActionState {
  updateTag("ops");
  refresh();
  return { done: message };
}

const id = (fd: FormData, key: string) => Number(fd.get(key)) || 0;
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

// --- Members ----------------------------------------------------------------

export async function claimSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const slot = id(fd, "op_slot_id");
  if (!slot) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("claim_op_slot", { p_op_slot_id: slot });
  if (error) return { error: friendlyError(error) };
  return finish("Slot claimed. You're on this op's net now: open it from the op page or The Net.");
}

export async function leaveSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  if (!op) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("leave_op_slot", { p_op_id: op });
  if (error) return { error: friendlyError(error) };
  return finish("You left your slot.");
}

export async function respond(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const response = text(fd, "response");
  if (!op || !["", "reserve", "absent"].includes(response)) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("respond_to_op", { p_op_id: op, p_response: response || null });
  if (error) return { error: friendlyError(error) };
  return finish(response === "reserve" ? "Marked as reserve. You're on this op's net now." : response === "absent" ? "Marked as absent." : "Response cleared.");
}

export async function requestSwap(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const member = text(fd, "member_id");
  if (!op || !uuid.test(member)) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("request_swap", { p_op_id: op, p_with: member });
  if (error) return { error: friendlyError(error) };
  return finish("Swap requested. They'll see it in their notifications.");
}

export async function answerSwap(_s: ActionState, fd: FormData): Promise<ActionState> {
  const swap = id(fd, "swap_id");
  const accept = text(fd, "accept") === "yes";
  if (!swap) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("answer_swap", { p_swap_id: swap, p_accept: accept });
  if (error) return { error: friendlyError(error) };
  return finish(accept ? "Swapped. You're in your new slot." : "Swap request closed.");
}

// --- Leaders ----------------------------------------------------------------

export async function assignOpSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const slot = id(fd, "op_slot_id");
  const member = text(fd, "member_id");
  if (!slot || (member && !uuid.test(member))) return { error: "Invalid request." };
  const supabase = await db();
  const { data, error } = await supabase.rpc("assign_op_slot", { p_op_slot_id: slot, p_member_id: member || null });
  if (error) return { error: friendlyError(error) };
  if (member) after(() => pingPlacement(supabase, slot, member));
  return finish(!member ? "Slot cleared." : data ? "Assigned (qualification override logged)." : "Assigned.");
}

type Details = { name: string; starts_at: string; duration_min: number; map: string | null; game_mode: string | null; cutoff_min: number };

function parseDetails(fd: FormData): Details | string {
  const name = text(fd, "name");
  const starts = new Date(text(fd, "starts_at"));
  const duration = Number(fd.get("duration_min"));
  const cutoff = Number(fd.get("cutoff_min"));
  if (name.length < 3 || name.length > 80) return "Name must be 3–80 characters.";
  if (Number.isNaN(starts.getTime())) return "Choose a start date and time.";
  if (!Number.isInteger(duration) || duration < 15 || duration > 720) return "Duration: 15–720 minutes.";
  if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 2880) return "Sign-up cut-off: 0–2880 minutes before start.";
  return {
    name,
    starts_at: starts.toISOString(),
    duration_min: duration,
    map: text(fd, "map").slice(0, 80) || null,
    game_mode: text(fd, "game_mode").slice(0, 80) || null,
    cutoff_min: cutoff,
  };
}

export async function createOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const d = parseDetails(fd);
  if (typeof d === "string") return { error: d };
  const supabase = await db();
  const { data, error } = await supabase.rpc("create_operation", {
    p_name: d.name,
    p_starts_at: d.starts_at,
    p_duration_min: d.duration_min,
    p_map: d.map,
    p_game_mode: d.game_mode,
    p_cutoff_min: d.cutoff_min,
  });
  if (error) return { error: friendlyError(error) };
  await assignCover(supabase, Number(data));
  updateTag("ops");
  redirect(`/ops/${data}/edit`);
}

export async function updateOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const d = parseDetails(fd);
  if (!op) return { error: "Invalid request." };
  if (typeof d === "string") return { error: d };
  const notes = text(fd, "notes");
  if (notes.length > 2000) return { error: "Keep notes under 2000 characters." };
  const briefing: Partial<Record<BriefingKey, string | null>> = {};
  for (const f of briefingFields) {
    const v = text(fd, f.key);
    if (v.length > 2000) return { error: `Keep ${f.label.toLowerCase()} under 2000 characters.` };
    briefing[f.key] = v || null;
  }
  const { error } = await (await db())
    .from("operations")
    .update({
      name: d.name,
      starts_at: d.starts_at,
      duration_min: d.duration_min,
      map: d.map,
      game_mode: d.game_mode,
      signup_cutoff: new Date(new Date(d.starts_at).getTime() - d.cutoff_min * 60_000).toISOString(),
      notes: notes || null,
      ...briefing,
    })
    .eq("id", op);
  if (error) return { error: friendlyError(error) };
  return finish("Saved.");
}

export async function messageOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const body = text(fd, "body");
  if (!op) return { error: "Invalid request." };
  if (body.length < 2 || body.length > 500) return { error: "Write 2 to 500 characters." };
  const { error } = await (await db()).rpc("post_op_message", { p_op_id: op, p_body: body });
  if (error) return { error: friendlyError(error) };
  return finish("Sent to everyone slotted or on reserve.");
}

export async function nudgeOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  if (!op) return { error: "Invalid request." };
  const { data, error } = await (await db()).rpc("nudge_op", { p_op_id: op });
  if (error) return { error: friendlyError(error) };
  const n = Number(data ?? 0);
  return finish(n ? `Reminder sent to ${n} member${n === 1 ? "" : "s"}.` : "Nobody to remind.");
}

export async function duplicateOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const weeks = id(fd, "weeks");
  if (!op || weeks < 1 || weeks > 12) return { error: "Choose 1 to 12 weeks." };
  const { data, error } = await (await db()).rpc("duplicate_operation", { p_op_id: op, p_weeks: weeks });
  if (error) return { error: friendlyError(error) };
  const ids = (data ?? []) as number[];
  updateTag("ops");
  redirect(ids.length ? `/ops/${ids[0]}/edit` : "/ops");
}

export async function setOpStatus(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const status = text(fd, "status");
  if (!op || !statuses.includes(status as (typeof statuses)[number])) return { error: "Invalid request." };
  const supabase = await db();
  const { data: before } = await supabase.from("operations").select("status").eq("id", op).maybeSingle();
  const { error } = await supabase.rpc("set_op_status", { p_op_id: op, p_status: status });
  if (error) return { error: friendlyError(error) };
  // Announce first publication only, not a re-publish after an edit round-trip to draft.
  if (status === "published" && before?.status === "draft") after(() => announceOp(supabase, op));
  return finish({ draft: "Back to draft.", published: "Published. Members can sign up.", completed: "Marked completed.", cancelled: "Cancelled." }[status]!);
}

export async function deleteOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  if (!op) return { error: "Invalid request." };
  const { error, count } = await (await db()).from("operations").delete({ count: "exact" }).eq("id", op);
  if (error) return { error: friendlyError(error) };
  if (!count) return { error: "Only an admin can delete an operation." };
  updateTag("ops");
  redirect("/ops");
}

export async function addOpSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const role = id(fd, "role_id");
  const label = text(fd, "unit_label");
  if (!op || !role) return { error: "Choose a role." };
  if (label.length < 1 || label.length > 40) return { error: "Unit: 1–40 characters." };
  const supabase = await db();
  const { data: last } = await supabase.from("op_slots").select("sort_order").eq("op_id", op).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("op_slots").insert({ op_id: op, role_id: role, unit_label: label, sort_order: (last?.sort_order ?? 0) + 1 });
  if (error) return { error: friendlyError(error) };
  return finish("Slot added.");
}

export async function retitleOpSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const slot = id(fd, "op_slot_id");
  const label = text(fd, "unit_label");
  const title = text(fd, "title");
  if (!slot || label.length < 1 || label.length > 40 || title.length > 40) return { error: "Unit: 1–40 characters; title up to 40." };
  const { error } = await (await db()).from("op_slots").update({ unit_label: label, title: title || null }).eq("id", slot);
  if (error) return { error: friendlyError(error) };
  return finish("Saved.");
}

export async function deleteOpSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const slot = id(fd, "op_slot_id");
  if (!slot) return { error: "Invalid request." };
  const { error } = await (await db()).from("op_slots").delete().eq("id", slot);
  if (error) return { error: friendlyError(error) };
  return finish("Slot removed.");
}

// --- Attendance -------------------------------------------------------------

const states = ["present", "late", "absent", "excused"] as const;

export async function recordAttendance(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const member = text(fd, "member_id");
  const state = text(fd, "state");
  if (!op || !uuid.test(member) || (state && !states.includes(state as (typeof states)[number]))) {
    return { error: "Choose a member and a mark." };
  }
  const { error } = await (await db()).rpc("record_attendance", { p_op_id: op, p_member_id: member, p_state: state || null });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: state ? "Saved." : "Removed." };
}

export async function markRemainingPresent(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  if (!op) return { error: "Invalid request." };
  const { data, error } = await (await db()).rpc("mark_remaining_present", { p_op_id: op });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: data ? `Marked ${data} present.` : "Everyone slotted is already marked." };
}

export async function completeAttendance(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  if (!op) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("complete_attendance", { p_op_id: op });
  if (error) return { error: friendlyError(error) };
  return finish("Attendance complete. The op is marked completed.");
}

// --- Discord notices (sent after the response; failures are only logged) ----

type Db = Awaited<ReturnType<typeof db>>;

async function announceOp(supabase: Db, opId: number) {
  const { data: op } = await supabase
    .from("operations")
    .select("id, name, starts_at, duration_min, map, game_mode, signup_cutoff, cover_image, slots:op_slots(id)")
    .eq("id", opId)
    .maybeSingle();
  if (!op) return;
  const where = [op.map, op.game_mode].filter(Boolean).join(" · ");
  const cover = coverFor(op);
  // Discord fetches the picture itself, so it needs the site's public address.
  const image = cover && process.env.NEXT_PUBLIC_SITE_URL ? siteLink(wallpaperThumb(cover)) : undefined;
  await notifyMembers(
    [
      `📣 **New operation: ${op.name}**`,
      `${discordTime(op.starts_at)} (${discordTime(op.starts_at, "R")})${where ? ` · ${where}` : ""}`,
      `${op.slots.length} slots · sign-up closes ${discordTime(op.signup_cutoff ?? op.starts_at, "R")}`,
      `Claim your slot: ${siteLink(`/ops/${op.id}`)}`,
    ].join("\n"),
    [],
    image,
  );
}

async function pingPlacement(supabase: Db, slotId: number, memberId: string) {
  const [{ data: slot }, { data: person }, { data: claims }] = await Promise.all([
    supabase
      .from("op_slots")
      .select("unit_label, title, role:roles(code, name), op:operations(id, name, starts_at, status)")
      .eq("id", slotId)
      .maybeSingle<{
        unit_label: string;
        title: string | null;
        role: { code: string; name: string } | null;
        op: { id: number; name: string; starts_at: string; status: string } | null;
      }>(),
    supabase.from("profiles").select("discord_id").eq("id", memberId).maybeSingle(),
    supabase.auth.getClaims(),
  ]);
  // Leaders placing themselves don't need a ping; drafts aren't announced yet.
  if (!slot?.op || slot.op.status !== "published" || !person?.discord_id || claims?.claims.sub === memberId) return;
  await notifyMembers(
    `🎯 <@${person.discord_id}> you've been placed in **${slot.unit_label}** as **${slot.title ?? slot.role?.name ?? "a slot"}** ` +
      `for **${slot.op.name}**, ${discordTime(slot.op.starts_at)}. Details: ${siteLink(`/ops/${slot.op.id}`)}`,
    [person.discord_id],
  );
}

export async function createTraining(_s: ActionState, fd: FormData): Promise<ActionState> {
  const name = text(fd, "name");
  const starts = new Date(text(fd, "starts_at"));
  const duration = Number(fd.get("duration_min"));
  const capacity = Number(fd.get("capacity"));
  const cutoff = Number(fd.get("cutoff_min"));
  const qual = id(fd, "qualification_id");
  if (name.length < 3 || name.length > 80) return { error: "Name must be 3–80 characters." };
  if (Number.isNaN(starts.getTime())) return { error: "Choose a start date and time." };
  if (!Number.isInteger(duration) || duration < 15 || duration > 720) return { error: "Duration: 15–720 minutes." };
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 40) return { error: "Trainees: 1–40." };
  if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 2880) return { error: "Sign-up cut-off: 0–2880 minutes before start." };
  const supabase = await db();
  const { data, error } = await supabase.rpc("create_training", {
    p_name: name,
    p_starts_at: starts.toISOString(),
    p_duration_min: duration,
    p_qualification_id: qual || null,
    p_capacity: capacity,
    p_cutoff_min: cutoff,
  });
  if (error) return { error: friendlyError(error) };
  await assignCover(supabase, Number(data));
  updateTag("ops");
  redirect(`/ops/${data}/edit`);
}

/** Leaders change an op's cover image, or reshuffle it. */
export async function setOpCover(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const choice = text(fd, "cover_image");
  const file = choice === "random" ? randomWallpaper() : choice;
  if (!op || !file || !isWallpaper(file)) return { error: "Choose an image." };
  const { error } = await (await db()).from("operations").update({ cover_image: file }).eq("id", op);
  if (error) return { error: friendlyError(error) };
  return finish("Cover updated.");
}

/** Every new op or training gets a random wallpaper as its cover. */
async function assignCover(supabase: Db, opId: number) {
  const file = randomWallpaper();
  if (!file || !opId) return;
  const { error } = await supabase.from("operations").update({ cover_image: file }).eq("id", opId);
  if (error) console.error("assignCover:", error.message);
}
