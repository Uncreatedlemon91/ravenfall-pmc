import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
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

/** Public milestones (no commendations), cached for the landing page. */
export async function getPublicActivity(limit = 8): Promise<ActivityItem[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("activity");
  const supabase = createPublicClient();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("activity_feed", { p_limit: limit });
  if (error) {
    console.error("getPublicActivity:", error.message);
    return [];
  }
  return (data ?? []) as ActivityItem[];
}

/** Everything a member may see, commendations included. */
export async function getMemberActivity(limit = 15): Promise<ActivityItem[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data } = await supabase.rpc("activity_feed", { p_limit: limit });
  return (data ?? []) as ActivityItem[];
}
