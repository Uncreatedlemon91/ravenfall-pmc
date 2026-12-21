import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ActivityItem = {
  at: string;
  kind: "promotion" | "qualification" | "award" | "joined" | "op" | "commendation";
  member_id: string | null;
  member_name: string | null;
  rank_code: string | null;
  detail: string;
  op_id: number | null;
};

/** Everything a member may see, commendations included. */
export async function getMemberActivity(limit = 15): Promise<ActivityItem[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data } = await supabase.rpc("activity_feed", { p_limit: limit });
  return (data ?? []) as ActivityItem[];
}
