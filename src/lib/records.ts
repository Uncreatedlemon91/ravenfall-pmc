import "server-only";
import { createClient } from "@/lib/supabase/server";

// Member-only data, read as the signed-in viewer so Row-Level Security
// decides what each person may see (e.g. notes for leadership only).

export type MemberSummary = {
  id: string;
  callsign: string | null;
  discord_name: string;
  avatar_url: string | null;
  tier: "guest" | "member" | "leader" | "admin";
  status: "active" | "loa" | "reserve" | "discharged";
  joined_at: string | null;
  rank: { id: number; code: string; name: string; sort_order: number } | null;
};

export type Proposal = "proposed" | "approved" | "rejected";

export type MemberRecord = MemberSummary & {
  discord_id: string | null;
  timezone: string | null;
  bio: string | null;
  quals: { id: number; status: Proposal; awarded_at: string | null; created_at: string; qualification: { id: number; code: string; name: string } }[];
  awards: { id: number; status: Proposal; citation: string | null; awarded_at: string | null; created_at: string; award: { id: number; name: string; description: string | null; precedence: number; ribbon_colors: string[] } }[];
  promotions: { id: number; status: Proposal; effective_on: string | null; created_at: string; from_rank: { code: string } | null; to_rank: { code: string; name: string } | null; approver: { callsign: string | null; discord_name: string } | null }[];
  notes: { id: number; author_id: string | null; severity: number; body: string; created_at: string; author: { callsign: string | null; discord_name: string } | null }[];
  leaves: { id: number; starts_on: string; ends_on: string; reason: string | null }[];
  /** Only for the member themselves and leadership; null for anyone else. */
  attendance: MemberAttendance | null;
};

export type AttendanceState = "present" | "late" | "absent" | "excused";

export type AttendanceStats = {
  member_id: string;
  attended_30: number;
  counted_30: number;
  attended_90: number;
  counted_90: number;
  attended_total: number;
  streak: number;
  last_attended_at: string | null;
};

export type MemberAttendance = {
  stats: AttendanceStats;
  recent: { state: AttendanceState; op: { id: number; name: string; starts_at: string } }[];
};

const summaryCols = "id, callsign, discord_name, avatar_url, tier, status, joined_at, rank:ranks(id, code, name, sort_order)";

export async function listMembers(): Promise<MemberSummary[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("profiles")
    .select(summaryCols)
    .neq("tier", "guest")
    .overrideTypes<MemberSummary[], { merge: false }>();
  if (error) {
    console.error("listMembers:", error.message);
    return [];
  }
  return [...(data ?? [])].sort(
    (a, b) =>
      (b.rank?.sort_order ?? -1) - (a.rank?.sort_order ?? -1) ||
      (a.callsign ?? a.discord_name).localeCompare(b.callsign ?? b.discord_name),
  );
}

export async function getMemberRecord(id: string): Promise<MemberRecord | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const [profile, quals, awards, promotions, notes, leaves, stats, recent] = await Promise.all([
    supabase.from("profiles").select(`${summaryCols}, discord_id, timezone, bio`).eq("id", id).maybeSingle(),
    supabase
      .from("member_quals")
      .select("id, status, awarded_at, created_at, qualification:qualifications(id, code, name)")
      .eq("member_id", id),
    supabase
      .from("member_awards")
      .select("id, status, citation, awarded_at, created_at, award:awards(id, name, description, precedence, ribbon_colors)")
      .eq("member_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("promotions")
      .select(
        "id, status, effective_on, created_at, from_rank:ranks!promotions_from_rank_id_fkey(code)," +
          " to_rank:ranks!promotions_to_rank_id_fkey(code, name), approver:profiles!promotions_approved_by_fkey(callsign, discord_name)",
      )
      .eq("member_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("notes")
      .select("id, author_id, severity, body, created_at, author:profiles!notes_author_id_fkey(callsign, discord_name)")
      .eq("member_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("leaves").select("id, starts_on, ends_on, reason").eq("member_id", id).order("starts_on", { ascending: false }),
    // Refused (42501) unless the viewer is this member or a leader.
    supabase.rpc("attendance_stats", { p_member_id: id }),
    supabase
      .from("attendance")
      .select("state, op:operations(id, name, starts_at)")
      .eq("member_id", id)
      .order("recorded_at", { ascending: false })
      .limit(10),
  ]);

  for (const r of [profile, quals, awards, promotions, notes, leaves]) {
    if (r.error) console.error("getMemberRecord:", r.error.message);
  }
  if (!profile.data || profile.data.tier === "guest") return null;

  const record = {
    ...(profile.data as unknown as MemberSummary & Pick<MemberRecord, "discord_id" | "timezone" | "bio">),
    quals: (quals.data ?? []) as unknown as MemberRecord["quals"],
    awards: ((awards.data ?? []) as unknown as MemberRecord["awards"]).sort(
      (a, b) => a.award.precedence - b.award.precedence,
    ),
    promotions: (promotions.data ?? []) as unknown as MemberRecord["promotions"],
    notes: (notes.data ?? []) as unknown as MemberRecord["notes"],
    leaves: (leaves.data ?? []) as unknown as MemberRecord["leaves"],
    attendance: stats.data?.[0]
      ? {
          stats: stats.data[0] as AttendanceStats,
          recent: ((recent.data ?? []) as unknown as MemberAttendance["recent"])
            .filter((r) => r.op)
            .sort((a, b) => b.op.starts_at.localeCompare(a.op.starts_at)),
        }
      : null,
  };
  record.quals.sort((a, b) => a.qualification.code.localeCompare(b.qualification.code));
  return record;
}

export async function getCatalogue() {
  const supabase = await createClient();
  if (!supabase) return { ranks: [], quals: [], awards: [] };
  const [ranks, quals, awards] = await Promise.all([
    supabase.from("ranks").select("id, code, name, sort_order").order("sort_order"),
    supabase.from("qualifications").select("id, code, name, description").order("code"),
    supabase.from("awards").select("id, name, description, precedence, ribbon_colors").order("precedence"),
  ]);
  return {
    ranks: (ranks.data ?? []) as { id: number; code: string; name: string; sort_order: number }[],
    quals: (quals.data ?? []) as { id: number; code: string; name: string; description: string | null }[],
    awards: (awards.data ?? []) as { id: number; name: string; description: string | null; precedence: number; ribbon_colors: string[] }[],
  };
}
