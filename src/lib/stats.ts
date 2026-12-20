import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { getUpcomingOps, type PublicOp } from "./ops";
import { getOrbat } from "./roster";

export type SiteStats = {
  members: number;
  slots: number;
  openSlots: number;
  squads: number;
  qualifications: number;
  opsCompleted: number;
  nextOp: PublicOp | null;
};

/** Headline numbers for the landing page. Null when the database is unavailable. */
export async function getSiteStats(): Promise<SiteStats | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("ops", "orbat");

  const supabase = createPublicClient();
  if (!supabase) return null;
  const [orbat, [nextOp], quals, completed] = await Promise.all([
    getOrbat(),
    getUpcomingOps(1),
    supabase.from("qualifications").select("id", { count: "exact", head: true }),
    supabase.from("public_ops").select("id", { count: "exact", head: true }).eq("status", "completed"),
  ]);
  if (!orbat) return null;
  const platoon = orbat.roots[0];
  return {
    members: orbat.totals.members,
    slots: orbat.totals.slots,
    openSlots: orbat.totals.slots - orbat.totals.filled,
    squads: platoon ? platoon.children.filter((c) => c.kind === "squad").length : 0,
    qualifications: quals.count ?? 0,
    opsCompleted: completed.count ?? 0,
    nextOp: nextOp ?? null,
  };
}

/**
 * How many people are online in the Discord server, from Discord's public
 * server widget. Needs DISCORD_GUILD_ID and the widget switched on
 * (Server Settings → Widget → Enable Server Widget). Null otherwise.
 */
export async function getDiscordPresence(): Promise<number | null> {
  "use cache";
  cacheLife("minutes");

  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !/^\d+$/.test(guild)) return null;
  try {
    const res = await fetch(`https://discord.com/api/guilds/${guild}/widget.json`);
    if (!res.ok) return null;
    const data = (await res.json()) as { presence_count?: number };
    return typeof data.presence_count === "number" ? data.presence_count : null;
  } catch {
    return null;
  }
}
