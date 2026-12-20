"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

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
  return finish("Slot claimed.");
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
  return finish(response === "reserve" ? "Marked as reserve." : response === "absent" ? "Marked as absent." : "Response cleared.");
}

// --- Leaders ----------------------------------------------------------------

export async function assignOpSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const slot = id(fd, "op_slot_id");
  const member = text(fd, "member_id");
  if (!slot || (member && !uuid.test(member))) return { error: "Invalid request." };
  const { data, error } = await (await db()).rpc("assign_op_slot", { p_op_slot_id: slot, p_member_id: member || null });
  if (error) return { error: friendlyError(error) };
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
  const { data, error } = await (await db()).rpc("create_operation", {
    p_name: d.name,
    p_starts_at: d.starts_at,
    p_duration_min: d.duration_min,
    p_map: d.map,
    p_game_mode: d.game_mode,
    p_cutoff_min: d.cutoff_min,
  });
  if (error) return { error: friendlyError(error) };
  updateTag("ops");
  redirect(`/ops/${data}/edit`);
}

const paragraphs = ["situation", "mission", "execution", "sustainment", "command_signal"] as const;

export async function updateOp(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const d = parseDetails(fd);
  if (!op) return { error: "Invalid request." };
  if (typeof d === "string") return { error: d };
  const orders = Object.fromEntries(paragraphs.map((p) => [p, text(fd, p).slice(0, 10000) || null]));
  const { error } = await (await db())
    .from("operations")
    .update({
      name: d.name,
      starts_at: d.starts_at,
      duration_min: d.duration_min,
      map: d.map,
      game_mode: d.game_mode,
      signup_cutoff: new Date(new Date(d.starts_at).getTime() - d.cutoff_min * 60_000).toISOString(),
      ...orders,
    })
    .eq("id", op);
  if (error) return { error: friendlyError(error) };
  return finish("Saved.");
}

export async function setOpStatus(_s: ActionState, fd: FormData): Promise<ActionState> {
  const op = id(fd, "op_id");
  const status = text(fd, "status");
  if (!op || !statuses.includes(status as (typeof statuses)[number])) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("set_op_status", { p_op_id: op, p_status: status });
  if (error) return { error: friendlyError(error) };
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
