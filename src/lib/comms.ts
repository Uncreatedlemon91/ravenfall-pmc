import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// Unit comms: the site's text channels (see the 20270104000000 migration).
// Who can read what is decided in the database; these helpers only read
// what the signed-in member is allowed to see.

import type { Channel, Message, Person } from "@/lib/comms-shared";
import { messageColumns, PAGE } from "@/lib/comms-shared";

export type { Channel, ChannelKind, Message, Person } from "@/lib/comms-shared";

/** The member's channels: open ops by start time, then squads, the leadership, and archived ops. */
export const myChannels = cache(async (): Promise<Channel[]> => {
  const supabase = await createClient();
  const { data } = (await supabase?.rpc("my_channels")) ?? {};
  const rank: Record<Channel["kind"], number> = { platoon: 0, recruits: 1, mentor: 2, op: 3, squad: 4, leaders: 5 };
  const order = (c: Channel) => (c.archived ? 9 : rank[c.kind]);
  return ((data ?? []) as Channel[]).sort(
    (a, b) =>
      order(a) - order(b) ||
      (a.archived ? (b.last_at ?? "").localeCompare(a.last_at ?? "") : (a.starts_at ?? "").localeCompare(b.starts_at ?? "")) ||
      a.name.localeCompare(b.name),
  );
});

/** Unread messages across the member's open channels, for the header. */
export function unreadTotal(channels: Channel[]) {
  return channels.reduce((n, c) => n + (c.archived ? 0 : c.unread), 0);
}

export async function commsUnread(): Promise<number> {
  return unreadTotal(await myChannels());
}

/** A channel's latest messages, its pins and its people, or null when the member can't read it. */
export async function getChannel(id: number) {
  const supabase = await createClient();
  if (!supabase) return null;
  const [{ data: latest }, { data: pinned }, { data: roster }] = await Promise.all([
    supabase.from("comms_messages").select(messageColumns).eq("channel_id", id).order("id", { ascending: false }).limit(PAGE + 1),
    supabase.from("comms_messages").select(messageColumns).eq("channel_id", id).eq("pinned", true).order("id"),
    supabase.rpc("channel_roster", { p_channel_id: id }),
  ]);
  const people = (roster ?? []) as Person[];
  if (people.length === 0) return null;
  const { data: claims } = await supabase.auth.getClaims();
  const me = claims?.claims.sub;
  const [{ count: posted }, { data: members }] = await Promise.all([
    supabase.from("comms_messages").select("id", { count: "exact", head: true }).eq("channel_id", id).eq("author_id", me ?? ""),
    // Everyone a mention could name, to warn when they aren't on this net.
    supabase.from("profiles").select("callsign, discord_name").in("tier", ["member", "leader", "admin"]).neq("status", "discharged"),
  ]);
  const memberNames = ((members ?? []) as { callsign: string | null; discord_name: string }[])
    .map((p) => p.callsign ?? p.discord_name)
    .filter((n) => /^[A-Za-z0-9_-]+$/.test(n));
  const rows = (latest ?? []) as Message[];
  const messages = rows.slice(0, PAGE).reverse();

  // Authors who have since left the channel still need a name.
  const known = new Set(people.map((p) => p.id));
  const missing = [...new Set(messages.flatMap((m) => (m.author_id && !known.has(m.author_id) ? [m.author_id] : [])))];
  const former: Person[] = [];
  if (missing.length) {
    const { data } = await supabase
      .from("profiles")
      .select("id, callsign, discord_name, avatar_url, rank:ranks(code)")
      .in("id", missing)
      .overrideTypes<{ id: string; callsign: string | null; discord_name: string; avatar_url: string | null; rank: { code: string } | null }[], { merge: false }>();
    for (const p of data ?? []) former.push({ id: p.id, name: p.callsign ?? p.discord_name, rank_code: p.rank?.code ?? null, avatar_url: p.avatar_url });
  }

  return { messages, hasMore: rows.length > PAGE, pinned: (pinned ?? []) as Message[], people, former, posted: (posted ?? 0) > 0, memberNames };
}

/** The channel for an op or a unit, if the member can read it. */
export async function channelFor(
  ref: { op_id: number } | { unit_id: number } | { kind: "platoon" | "recruits" | "mentor" },
): Promise<{ id: number; unread: number; name: string } | null> {
  const channels = await myChannels();
  const c = channels.find((x) =>
    "op_id" in ref ? x.op_id === ref.op_id : "unit_id" in ref ? x.unit_id === ref.unit_id : x.kind === ref.kind && !x.archived,
  );
  return c ? { id: c.id, unread: c.unread, name: c.name } : null;
}
