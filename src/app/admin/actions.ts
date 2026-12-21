"use server";

import { refresh, updateTag } from "next/cache";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

const uuid = /^[0-9a-f-]{36}$/i;
const kinds = ["hq", "squad", "fireteam", "element"] as const;

async function db() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Not connected");
  return supabase;
}

function finish(message: string, orbat = true): ActionState {
  if (orbat) updateTag("orbat");
  refresh();
  return { done: message };
}

// --- ORBAT ------------------------------------------------------------------

export async function assignSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const slot = Number(fd.get("slot_id"));
  const member = String(fd.get("member_id") ?? "");
  if (!slot || (member && !uuid.test(member))) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("assign_slot", { p_slot_id: slot, p_member_id: member || null });
  if (error) return { error: friendlyError(error) };
  return finish(member ? "Assigned." : "Slot cleared.");
}

export async function addUnit(_s: ActionState, fd: FormData): Promise<ActionState> {
  const name = String(fd.get("name") ?? "").trim();
  const callsign = String(fd.get("callsign") ?? "").trim();
  const kind = String(fd.get("kind"));
  const parent = Number(fd.get("parent_id"));
  if (name.length < 2 || name.length > 40) return { error: "Name must be 2–40 characters." };
  if (!kinds.includes(kind as (typeof kinds)[number]) || !parent) return { error: "Choose a type and parent." };
  const { error } = await (await db())
    .from("units")
    .insert({ name, callsign: callsign || null, kind, parent_id: parent, sort_order: Number(fd.get("sort_order") ?? 50) || 50 });
  if (error) return { error: friendlyError(error) };
  return finish(`${name} added.`);
}

export async function renameUnit(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("unit_id"));
  const name = String(fd.get("name") ?? "").trim();
  const callsign = String(fd.get("callsign") ?? "").trim();
  if (!id || name.length < 2 || name.length > 40) return { error: "Name must be 2–40 characters." };
  const { error } = await (await db()).from("units").update({ name, callsign: callsign || null }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  return finish("Saved.");
}

export async function deleteUnit(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("unit_id"));
  if (!id) return { error: "Invalid request." };
  const { error, count } = await (await db()).from("units").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  if (!count) return { error: "Only admins can change the structure." };
  return finish("Removed.");
}

export async function addSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const unit = Number(fd.get("unit_id"));
  const role = Number(fd.get("role_id"));
  if (!unit || !role) return { error: "Choose a role." };
  const supabase = await db();
  const { count } = await supabase.from("slots").select("id", { count: "exact", head: true }).eq("unit_id", unit);
  const { error } = await supabase.from("slots").insert({ unit_id: unit, role_id: role, sort_order: count ?? 0 });
  if (error) return { error: friendlyError(error) };
  return finish("Slot added.");
}

export async function deleteSlot(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("slot_id"));
  if (!id) return { error: "Invalid request." };
  const { error, count } = await (await db()).from("slots").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  if (!count) return { error: "Only admins can change the structure." };
  return finish("Slot removed.");
}

// --- Approvals --------------------------------------------------------------

export async function decideProposal(_s: ActionState, fd: FormData): Promise<ActionState> {
  const kind = String(fd.get("kind"));
  const id = Number(fd.get("id"));
  const approve = fd.get("decision") === "approve";
  if (!["qual", "award", "promotion"].includes(kind) || !id) return { error: "Invalid request." };
  const { error } = await (await db()).rpc("decide_proposal", { p_kind: kind, p_id: id, p_approve: approve });
  if (error) return { error: friendlyError(error) };
  return finish(approve ? "Approved." : "Rejected.", kind === "promotion");
}

// --- Catalogue --------------------------------------------------------------

export async function saveQualification(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("id")) || null;
  const code = String(fd.get("code") ?? "").trim().toUpperCase();
  const name = String(fd.get("name") ?? "").trim();
  const description = String(fd.get("description") ?? "").trim();
  if (!/^[A-Z0-9-]{2,8}$/.test(code)) return { error: "Code: 2–8 letters, numbers or dashes." };
  if (name.length < 2 || name.length > 60) return { error: "Name must be 2–60 characters." };
  const row = { code, name, description: description || null };
  const supabase = await db();
  const { error } = id
    ? await supabase.from("qualifications").update(row).eq("id", id)
    : await supabase.from("qualifications").insert(row);
  if (error) return { error: friendlyError(error) };
  return finish(id ? "Saved." : `${code} added.`, false);
}

export async function saveAward(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("id")) || null;
  const name = String(fd.get("name") ?? "").trim();
  const description = String(fd.get("description") ?? "").trim();
  const precedence = Number(fd.get("precedence") ?? 100);
  const colors = String(fd.get("ribbon_colors") ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((c) => (c.startsWith("#") ? c : `#${c}`).toLowerCase());
  if (name.length < 2 || name.length > 60) return { error: "Name must be 2–60 characters." };
  if (colors.length < 1 || colors.length > 7 || !colors.every((c) => /^#[0-9a-f]{6}$/.test(c))) {
    return { error: "Ribbon: 1–7 colours like #c8102e, separated by commas." };
  }
  const row = { name, description: description || null, precedence: Number.isFinite(precedence) ? precedence : 100, ribbon_colors: colors };
  const supabase = await db();
  const { error } = id ? await supabase.from("awards").update(row).eq("id", id) : await supabase.from("awards").insert(row);
  if (error) return { error: friendlyError(error) };
  return finish(id ? "Saved." : `${name} added.`, false);
}

/** The kit list shown to members slotted in a role. */
export async function saveLoadout(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("id"));
  const loadout = String(fd.get("loadout") ?? "").trim();
  if (!id) return { error: "Invalid request." };
  if (loadout.length > 1000) return { error: "Keep the loadout under 1000 characters." };
  const { error } = await (await db()).from("roles").update({ loadout: loadout || null }).eq("id", id);
  if (error) return { error: friendlyError(error) };
  return finish("Loadout saved.", false);
}

/** Replace the set of quals a role (or rank) requires. */
export async function saveRequirements(_s: ActionState, fd: FormData): Promise<ActionState> {
  const target = String(fd.get("target"));
  const id = Number(fd.get("id"));
  const quals = fd.getAll("qualification_id").map(Number).filter(Boolean);
  if (!id || (target !== "role" && target !== "rank")) return { error: "Invalid request." };
  const table = target === "role" ? "role_requirements" : "rank_requirements";
  const key = target === "role" ? "role_id" : "rank_id";
  const supabase = await db();
  const del = await supabase.from(table).delete().eq(key, id);
  if (del.error) return { error: friendlyError(del.error) };
  if (quals.length > 0) {
    const ins = await supabase.from(table).insert(quals.map((q) => ({ [key]: id, qualification_id: q })));
    if (ins.error) return { error: friendlyError(ins.error) };
  }
  return finish("Requirements saved.", false);
}
