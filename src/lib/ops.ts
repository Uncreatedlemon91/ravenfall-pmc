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

export type Op = Omit<OpSummary, "slots"> & {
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
  role: { id: number; code: string; name: string; is_leader: boolean };
  required: string[];
  missing: string[];
};

export type OpDetail = {
  op: Op;
  slots: OpSlot[];
  responses: { member_id: string; response: "reserve" | "absent" }[];
  people: Map<string, OpPerson>;
  /** When this was read, for deciding whether sign-up is open. */
  now: number;
};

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
  const [op, slots, locks, responses, roster] = await Promise.all([
    supabase
      .from("operations")
      .select("id, name, starts_at, duration_min, map, game_mode, status, signup_cutoff, kind, cover_image, qualification_id, notes, created_by")
      .eq("id", id)
      .maybeSingle<Op>(),
    supabase
      .from("op_slots")
      .select("id, unit_label, title, sort_order, member_id, qual_override, role:roles(id, code, name, is_leader)")
      .eq("op_id", id)
      .order("sort_order")
      .overrideTypes<Omit<OpSlot, "required" | "missing">[], { merge: false }>(),
    supabase.rpc("op_slot_locks", { p_op_id: id }),
    supabase.from("op_responses").select("member_id, response").eq("op_id", id),
    supabase.from("public_roster").select("id, callsign, discord_name, rank_code, status"),
  ]);
  if (op.error || !op.data) return null;
  const lockBy = new Map(
    ((locks.data ?? []) as { op_slot_id: number; required: string[]; missing: string[] }[]).map((l) => [l.op_slot_id, l]),
  );
  return {
    op: op.data,
    slots: (slots.data ?? []).map((s) => ({ ...s, required: lockBy.get(s.id)?.required ?? [], missing: lockBy.get(s.id)?.missing ?? [] })),
    responses: (responses.data ?? []) as OpDetail["responses"],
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
