import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

export type PublicOp = {
  id: number;
  name: string;
  starts_at: string;
  duration_min: number;
  map: string | null;
  game_mode: string | null;
  slots_total: number;
  slots_open: number;
  cover_image: string | null;
};

/** The next published operations, for the public landing page. */
export async function getUpcomingOps(limit = 3): Promise<PublicOp[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("ops");

  const supabase = createPublicClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("public_ops")
    .select("id, name, starts_at, duration_min, map, game_mode, slots_total, slots_open, cover_image")
    .eq("status", "published")
    .gte("starts_at", new Date().toISOString())
    .order("starts_at")
    .limit(limit);

  if (error) {
    console.error("getUpcomingOps:", error.message);
    return [];
  }
  return data ?? [];
}

export type PublicOpDetail = PublicOp & {
  status: "published" | "completed";
  signup_cutoff: string | null;
  kind: "operation" | "training";
};

/** One published or completed op as visitors see it: no names, no notes. */
export async function getPublicOp(id: number): Promise<PublicOpDetail | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("ops");

  const supabase = createPublicClient();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("public_ops")
    .select("id, name, starts_at, duration_min, map, game_mode, slots_total, slots_open, cover_image, status, signup_cutoff, kind")
    .eq("id", id)
    .maybeSingle<PublicOpDetail>();
  if (error) {
    console.error("getPublicOp:", error.message);
    return null;
  }
  return data;
}

// --- Member and leader views (read as the signed-in viewer; RLS decides) ---

export type OpStatus = "draft" | "published" | "completed" | "cancelled";

export type OpSummary = {
  id: number;
  name: string;
  starts_at: string;
  duration_min: number;
  map: string | null;
  game_mode: string | null;
  status: OpStatus;
  signup_cutoff: string | null;
  kind: "operation" | "training";
  cover_image: string | null;
  slots: { id: number; member_id: string | null; unit_label: string; role: { code: string } }[];
};

export const briefingFields = [
  { key: "situation", label: "Situation", hint: "Enemy, terrain, friendly forces" },
  { key: "mission", label: "Mission", hint: "Who, what, where, when, why" },
  { key: "execution", label: "Execution", hint: "The plan: phases, tasks per squad, timings" },
  { key: "sustainment", label: "Sustainment", hint: "Resupply, rally points, medical" },
  { key: "command_signal", label: "Command and signal", hint: "Chain of command, radio nets, callsigns" },
] as const;
export type BriefingKey = (typeof briefingFields)[number]["key"];

export type Op = Omit<OpSummary, "slots"> & Record<BriefingKey, string | null> & {
  notes: string | null;
  qualification_id: number | null;
  created_by: string | null;
};

export type OpSlot = {
  id: number;
  unit_label: string;
  title: string | null;
  sort_order: number;
  member_id: string | null;
  qual_override: boolean;
  role: { id: number; code: string; name: string; is_leader: boolean; loadout: string | null };
  required: string[];
  missing: string[];
};

export type OpDetail = {
  op: Op;
  slots: OpSlot[];
  responses: { member_id: string; response: "reserve" | "absent" }[];
  people: Map<string, OpPerson>;
  /** Pending swaps the viewer asked for or was asked. */
  swaps: OpSwap[];
  /** The viewer's place on the reserve list (1 = next in), if on it. */
  reservePosition: number | null;
  /** Leaders' messages to the op, newest first. */
  messages: OpMessage[];
  /** Leaders only: active members who haven't taken a slot or answered. */
  silent: SilentMember[];
  /** When this was read, for deciding whether sign-up is open. */
  now: number;
};

export type OpMessage = { id: number; body: string; created_at: string; author: { callsign: string | null; discord_name: string } | null };
export type SilentMember = { id: string; callsign: string | null; discord_name: string; rank_code: string | null; on_leave: boolean };

export type OpSwap = { id: number; from_id: string; to_id: string; created_at: string };

export type OpPerson = { id: string; callsign: string | null; discord_name: string; rank_code: string | null; status: string };

/** Every op the viewer may see, soonest first, with the time it was read. */
export async function listOps(): Promise<{ ops: OpSummary[]; now: number }> {
  const supabase = await createClient();
  if (!supabase) return { ops: [], now: Date.now() };
  const { data, error } = await supabase
    .from("operations")
    .select("id, name, starts_at, duration_min, map, game_mode, status, signup_cutoff, kind, cover_image, slots:op_slots(id, member_id, unit_label, role:roles(code))")
    .order("starts_at")
    .overrideTypes<OpSummary[], { merge: false }>();
  if (error) {
    console.error("listOps:", error.message);
    return { ops: [], now: Date.now() };
  }
  return { ops: data ?? [], now: Date.now() };
}

/** One op with its notes, op ORBAT, the viewer's locks and responses. */
export async function getOp(id: number): Promise<OpDetail | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const [op, slots, locks, responses, roster, swaps, position, messages, silent] = await Promise.all([
    supabase
      .from("operations")
      .select(
        "id, name, starts_at, duration_min, map, game_mode, status, signup_cutoff, kind, cover_image, qualification_id, notes, created_by, situation, mission, execution, sustainment, command_signal",
      )
      .eq("id", id)
      .maybeSingle<Op>(),
    supabase
      .from("op_slots")
      .select("id, unit_label, title, sort_order, member_id, qual_override, role:roles(id, code, name, is_leader, loadout)")
      .eq("op_id", id)
      .order("sort_order")
      .overrideTypes<Omit<OpSlot, "required" | "missing">[], { merge: false }>(),
    supabase.rpc("op_slot_locks", { p_op_id: id }),
    supabase.from("op_responses").select("member_id, response").eq("op_id", id),
    supabase.from("public_roster").select("id, callsign, discord_name, rank_code, status"),
    supabase.from("op_swaps").select("id, from_id, to_id, created_at").eq("op_id", id).eq("status", "pending").order("created_at"),
    supabase.rpc("reserve_position", { p_op_id: id }),
    supabase
      .from("op_messages")
      .select("id, body, created_at, author:profiles(callsign, discord_name)")
      .eq("op_id", id)
      .order("created_at", { ascending: false })
      .limit(20)
      .overrideTypes<OpMessage[], { merge: false }>(),
    supabase.rpc("op_silent_members", { p_op_id: id }),
  ]);
  if (op.error || !op.data) return null;
  const lockBy = new Map(
    ((locks.data ?? []) as { op_slot_id: number; required: string[]; missing: string[] }[]).map((l) => [l.op_slot_id, l]),
  );
  return {
    op: op.data,
    slots: (slots.data ?? []).map((s) => ({ ...s, required: lockBy.get(s.id)?.required ?? [], missing: lockBy.get(s.id)?.missing ?? [] })),
    responses: (responses.data ?? []) as OpDetail["responses"],
    swaps: (swaps.data ?? []) as OpSwap[],
    reservePosition: typeof position.data === "number" ? position.data : null,
    messages: messages.data ?? [],
    silent: (silent.data ?? []) as SilentMember[],
    now: Date.now(),
    people: new Map(((roster.data ?? []) as OpPerson[]).map((p) => [p.id, p])),
  };
}

/** Group op slots by unit label, keeping ORBAT order. */
export function groupSlots(slots: OpSlot[]) {
  const groups = new Map<string, OpSlot[]>();
  for (const s of slots) groups.set(s.unit_label, [...(groups.get(s.unit_label) ?? []), s]);
  return [...groups.entries()].map(([label, items]) => ({ label, items }));
}

/** signupOpen() as of now, for pages without a `now` of their own. */
export function signupOpenNow(op: Pick<Op, "status" | "starts_at" | "signup_cutoff">) {
  return signupOpen(op, Date.now());
}

export function signupOpen(op: Pick<Op, "status" | "starts_at" | "signup_cutoff">, now: number) {
  return op.status === "published" && now < new Date(op.signup_cutoff ?? op.starts_at).getTime();
}

export type MyOp = {
  id: number;
  name: string;
  starts_at: string;
  duration_min: number;
  kind: string;
  role: string | null;
  role_code: string | null;
  unit: string | null;
  /** Upcoming: 'slot' or 'reserve'. Past: the attendance state. */
  state: string;
};

/** The signed-in member's upcoming ops (slotted or reserve) and the ops they attended. */
export async function getMyOps(memberId: string): Promise<{ upcoming: MyOp[]; past: MyOp[] }> {
  const supabase = await createClient();
  if (!supabase) return { upcoming: [], past: [] };
  type Join = { id: number; name: string; starts_at: string; duration_min: number; kind: string; status: string };
  const since = new Date(Date.now() - 6 * 3600_000).toISOString();
  const [slots, reserve, attended] = await Promise.all([
    supabase
      .from("op_slots")
      .select("op_id, unit_label, title, role:roles(code, name), op:operations!inner(id, name, starts_at, duration_min, kind, status)")
      .eq("member_id", memberId)
      .eq("op.status", "published")
      .gte("op.starts_at", since)
      .overrideTypes<{ op_id: number; unit_label: string; title: string | null; role: { code: string; name: string }; op: Join }[], { merge: false }>(),
    supabase
      .from("op_responses")
      .select("op:operations!inner(id, name, starts_at, duration_min, kind, status)")
      .eq("member_id", memberId)
      .eq("response", "reserve")
      .eq("op.status", "published")
      .gte("op.starts_at", since)
      .overrideTypes<{ op: Join }[], { merge: false }>(),
    supabase
      .from("attendance")
      .select("state, op:operations!inner(id, name, starts_at, duration_min, kind, status)")
      .eq("member_id", memberId)
      .in("state", ["present", "late"])
      .order("recorded_at", { ascending: false })
      .limit(40)
      .overrideTypes<{ state: string; op: Join }[], { merge: false }>(),
  ]);
  const base = (o: Join) => ({ id: o.id, name: o.name, starts_at: o.starts_at, duration_min: o.duration_min, kind: o.kind });
  const upcoming: MyOp[] = [
    ...(slots.data ?? []).map((s) => ({ ...base(s.op), role: s.title ?? s.role.name, role_code: s.role.code, unit: s.unit_label, state: "slot" })),
    ...(reserve.data ?? []).map((r) => ({ ...base(r.op), role: null, role_code: null, unit: null, state: "reserve" })),
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  // The slot each attended op had them in, where it still exists.
  const pastOps = (attended.data ?? []).map((a) => a.op.id);
  const roles = pastOps.length
    ? await supabase
        .from("op_slots")
        .select("op_id, unit_label, title, role:roles(code, name)")
        .eq("member_id", memberId)
        .in("op_id", pastOps)
        .overrideTypes<{ op_id: number; unit_label: string; title: string | null; role: { code: string; name: string } }[], { merge: false }>()
    : { data: [] };
  const roleOf = new Map((roles.data ?? []).map((r) => [r.op_id, r]));
  const past = (attended.data ?? [])
    .map((a) => {
      const r = roleOf.get(a.op.id);
      return { ...base(a.op), role: r ? (r.title ?? r.role.name) : null, role_code: r?.role.code ?? null, unit: r?.unit_label ?? null, state: a.state };
    })
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  return { upcoming, past };
}
