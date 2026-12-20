import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Tier = "guest" | "member" | "leader" | "admin";

export type CurrentProfile = {
  id: string;
  discordName: string;
  avatarUrl: string | null;
  callsign: string | null;
  tier: Tier;
  status: string;
  rankCode: string | null;
  rankName: string | null;
};

/**
 * The signed-in visitor's profile, or null when signed out (or Supabase is
 * not configured). Reads the session cookie: render callers inside <Suspense>.
 */
export async function getCurrentProfile(): Promise<CurrentProfile | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, discord_name, avatar_url, callsign, tier, status, ranks(code, name)")
    .eq("id", userId)
    .maybeSingle();
  if (!data) return null;

  const rank = (Array.isArray(data.ranks) ? data.ranks[0] : data.ranks) as
    | { code: string; name: string }
    | null;
  return {
    id: data.id,
    discordName: data.discord_name,
    avatarUrl: data.avatar_url,
    callsign: data.callsign,
    tier: data.tier as Tier,
    status: data.status,
    rankCode: rank?.code ?? null,
    rankName: rank?.name ?? null,
  };
}

const tierRank: Record<Tier, number> = { guest: 0, member: 1, leader: 2, admin: 3 };

export function hasTier(profile: Pick<CurrentProfile, "tier"> | null, min: Tier) {
  return profile !== null && tierRank[profile.tier] >= tierRank[min];
}
