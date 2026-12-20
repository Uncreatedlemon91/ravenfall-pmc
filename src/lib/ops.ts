import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";

export type PublicOp = {
  id: number;
  name: string;
  starts_at: string;
  duration_min: number;
  map: string | null;
  game_mode: string | null;
  slots_total: number;
  slots_open: number;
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
    .select("id, name, starts_at, duration_min, map, game_mode, slots_total, slots_open")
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
