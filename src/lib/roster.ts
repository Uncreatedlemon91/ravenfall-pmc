import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";

// Public ORBAT data: structure, slots and who holds them (names and ranks
// only, from the public_roster view). Cached; edits call updateTag("orbat").

export type SlotHolder = {
  id: string;
  callsign: string | null;
  discord_name: string;
  avatar_url: string | null;
  status: "active" | "loa" | "reserve" | "discharged";
  rank_code: string | null;
  rank_name: string | null;
  rank_order: number | null;
};

export type OrbatSlot = {
  id: number;
  unitId: number;
  roleId: number;
  roleCode: string;
  roleName: string;
  isLeader: boolean;
  title: string | null;
  holder: SlotHolder | null;
};

export type OrbatUnit = {
  id: number;
  name: string;
  callsign: string | null;
  kind: "platoon" | "hq" | "squad" | "fireteam" | "element";
  slots: OrbatSlot[];
  children: OrbatUnit[];
};

export type Orbat = {
  roots: OrbatUnit[];
  roster: SlotHolder[];
  totals: { slots: number; filled: number; members: number };
};

type UnitRow = { id: number; parent_id: number | null; name: string; callsign: string | null; kind: OrbatUnit["kind"]; sort_order: number };
type SlotRow = { id: number; unit_id: number; role_id: number; title: string | null; sort_order: number; member_id: string | null };
type RoleRow = { id: number; code: string; name: string; is_leader: boolean };

export async function getOrbat(): Promise<Orbat | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("orbat");

  const supabase = createPublicClient();
  if (!supabase) return null;

  const [units, slots, roles, roster] = await Promise.all([
    supabase.from("units").select("id, parent_id, name, callsign, kind, sort_order").order("sort_order"),
    supabase.from("slots").select("id, unit_id, role_id, title, sort_order, member_id").order("sort_order"),
    supabase.from("roles").select("id, code, name, is_leader"),
    supabase.from("public_roster").select("id, callsign, discord_name, avatar_url, status, rank_code, rank_name, rank_order"),
  ]);
  const error = units.error ?? slots.error ?? roles.error ?? roster.error;
  if (error) {
    console.error("getOrbat:", error.message);
    return null;
  }
  return buildOrbat(units.data as UnitRow[], slots.data as SlotRow[], roles.data as RoleRow[], roster.data as SlotHolder[]);
}

function buildOrbat(units: UnitRow[], slots: SlotRow[], roles: RoleRow[], roster: SlotHolder[]): Orbat {
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const holderById = new Map(roster.map((p) => [p.id, p]));
  const nodes = new Map<number, OrbatUnit>(
    units.map((u) => [u.id, { id: u.id, name: u.name, callsign: u.callsign, kind: u.kind, slots: [], children: [] }]),
  );

  for (const s of slots) {
    const role = roleById.get(s.role_id);
    nodes.get(s.unit_id)?.slots.push({
      id: s.id,
      unitId: s.unit_id,
      roleId: s.role_id,
      roleCode: role?.code ?? "?",
      roleName: role?.name ?? "Unknown role",
      isLeader: role?.is_leader ?? false,
      title: s.title,
      holder: s.member_id ? (holderById.get(s.member_id) ?? null) : null,
    });
  }

  const roots: OrbatUnit[] = [];
  for (const u of units) {
    const node = nodes.get(u.id)!;
    const parent = u.parent_id ? nodes.get(u.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const filled = slots.filter((s) => s.member_id && holderById.has(s.member_id)).length;
  return { roots, roster, totals: { slots: slots.length, filled, members: roster.length } };
}

/** Every slot in a unit and its descendants, in display order. */
export function allSlots(unit: OrbatUnit): OrbatSlot[] {
  return [...unit.slots, ...unit.children.flatMap(allSlots)];
}

/** "1-1 / Alpha" style label for each slot id, and the slot held by each member. */
export function slotIndex(orbat: Orbat) {
  const bySlot = new Map<number, { label: string; slot: OrbatSlot }>();
  const byMember = new Map<string, { label: string; slot: OrbatSlot }>();
  const walk = (unit: OrbatUnit, trail: string[]) => {
    const here = unit.kind === "platoon" ? trail : [...trail, unit.callsign ?? unit.name];
    for (const slot of unit.slots) {
      const entry = { label: here.join(" / ") || unit.name, slot };
      bySlot.set(slot.id, entry);
      if (slot.holder) byMember.set(slot.holder.id, entry);
    }
    unit.children.forEach((c) => walk(c, here));
  };
  orbat.roots.forEach((r) => walk(r, []));
  return { bySlot, byMember };
}

export function displayName(p: { callsign: string | null; discord_name: string }) {
  return p.callsign ?? p.discord_name;
}
