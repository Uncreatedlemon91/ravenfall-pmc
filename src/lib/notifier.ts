import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { discordTime, notifyLeadership, notifyMembers, notifyPersonnel, personnelWebhook, siteLink } from "@/lib/discord";
import { kinds, shops, isShop, type Kind } from "@/lib/staff";
import { createServiceClient } from "@/lib/supabase/service";

// Scheduled Discord notices, run by /api/cron/tick every ~10 minutes.
// Each notice is claimed in notification_log before it is sent, so a notice
// goes out once however often (or however concurrently) the job runs.

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const CHECK_IN_AFTER_DAYS = 21;
const MENTOR_NUDGE_AFTER_DAYS = 14;

type Db = SupabaseClient;

type Op = {
  id: number;
  name: string;
  starts_at: string;
  signup_cutoff: string | null;
  slots_open: number;
  slots_total: number;
  kind: string;
};

type Person = {
  id: string;
  discord_id: string | null;
  discord_name: string;
  callsign: string | null;
  tier: string;
  status: string;
  joined_at: string | null;
  mentor_id: string | null;
};

type Stats = { member_id: string; attended_total: number; last_attended_at: string | null };

export type TickResult = Record<string, number | string>;

/** Returns true if this (kind, key) was not sent before, and marks it sent. */
async function claim(db: Db, kind: string, key: string) {
  const { data, error } = await db
    .from("notification_log")
    .upsert({ kind, key }, { onConflict: "kind,key", ignoreDuplicates: true })
    .select("key");
  if (error) {
    console.error("notifier claim:", error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

const nameOf = (p: Pick<Person, "callsign" | "discord_name">) => p.callsign ?? p.discord_name;
const mention = (p: Pick<Person, "discord_id" | "callsign" | "discord_name">) =>
  p.discord_id ? `<@${p.discord_id}>` : `**${nameOf(p)}**`;

async function upcomingOps(db: Db, now: number) {
  const { data, error } = await db
    .from("public_ops")
    .select("id, name, starts_at, signup_cutoff, slots_open, slots_total, kind")
    .eq("status", "published")
    .gt("starts_at", new Date(now).toISOString())
    .order("starts_at")
    .overrideTypes<Op[], { merge: false }>();
  if (error) throw new Error(`public_ops: ${error.message}`);
  return data ?? [];
}

/** Ops starting within the hour: ping everyone slotted in them. */
async function opStartingSoon(db: Db, ops: Op[], now: number) {
  let sent = 0;
  for (const op of ops) {
    if (new Date(op.starts_at).getTime() > now + 65 * MIN) continue;
    if (!(await claim(db, "op_hour", String(op.id)))) continue;
    const { data: slots } = await db
      .from("op_slots")
      .select("member:profiles(discord_id)")
      .eq("op_id", op.id)
      .not("member_id", "is", null)
      .overrideTypes<{ member: { discord_id: string | null } | null }[], { merge: false }>();
    const ids = [...new Set((slots ?? []).map((s) => s.member?.discord_id).filter((x): x is string => !!x))];
    await notifyMembers(
      [
        `🪖 **${op.name} starts ${discordTime(op.starts_at, "R")}**`,
        ids.length ? `Slotted: ${ids.map((id) => `<@${id}>`).join(" ")}` : "Nobody slotted yet.",
        `Briefing: ${siteLink(`/ops/${op.id}`)}`,
      ].join("\n"),
      ids,
    );
    sent++;
  }
  return sent;
}

/** Sign-up closes within 24 hours and slots remain. */
async function signupClosing(db: Db | null, ops: Op[], now: number) {
  let sent = 0;
  for (const op of ops) {
    const closes = op.signup_cutoff ?? op.starts_at;
    const t = new Date(closes).getTime();
    if (t <= now || t > now + DAY || op.slots_open === 0) continue;
    if (db && !(await claim(db, "signup_closing", String(op.id)))) continue;
    await notifyMembers(
      [
        `⏰ **Sign-up for ${op.name} closes ${discordTime(closes, "R")}**`,
        `Starts ${discordTime(op.starts_at)} · ${op.slots_open}/${op.slots_total} slots open`,
        `Claim your slot: ${siteLink(`/ops/${op.id}`)}`,
      ].join("\n"),
    );
    sent++;
  }
  return sent;
}

/** Members whose leave ended in the last few days get a welcome back. */
async function leaveReturns(db: Db, ops: Op[], now: number) {
  const today = new Date(now).toISOString().slice(0, 10);
  const since = new Date(now - 3 * DAY).toISOString().slice(0, 10);
  const { data } = await db
    .from("leaves")
    .select("id, ends_on, member:profiles(id, discord_id, discord_name, callsign, status)")
    .lt("ends_on", today)
    .gte("ends_on", since)
    .overrideTypes<
      { id: number; ends_on: string; member: Pick<Person, "id" | "discord_id" | "discord_name" | "callsign" | "status"> | null }[],
      { merge: false }
    >();
  const next = ops.find((o) => o.kind === "operation") ?? ops[0];
  let sent = 0;
  for (const leave of data ?? []) {
    const m = leave.member;
    if (!m || m.status === "discharged") continue;
    if (!(await claim(db, "leave_return", String(leave.id)))) continue;
    await notifyMembers(
      `👋 Welcome back, ${mention(m)}! ` +
        (next
          ? `Next up: **${next.name}**, ${discordTime(next.starts_at)}. Grab a slot: ${siteLink(`/ops/${next.id}`)}`
          : `Check the schedule: ${siteLink("/ops")}`),
      m.discord_id ? [m.discord_id] : [],
    );
    sent++;
  }
  return sent;
}

/**
 * One leadership message listing members to check in with: recruits with
 * no op after two weeks (pinging their mentor), and anyone quiet for three.
 */
async function driftReport(db: Db, now: number) {
  const [{ data: people }, { data: statsData, error }, { data: onLeave }] = await Promise.all([
    db
      .from("profiles")
      .select("id, discord_id, discord_name, callsign, tier, status, joined_at, mentor_id")
      .neq("tier", "guest")
      .overrideTypes<Person[], { merge: false }>(),
    db.rpc("attendance_stats_unchecked", { p_member_id: null }),
    db
      .from("leaves")
      .select("member_id")
      .lte("starts_on", new Date(now).toISOString().slice(0, 10))
      .gte("ends_on", new Date(now - 7 * DAY).toISOString().slice(0, 10)),
  ]);
  if (error) throw new Error(`attendance_stats_unchecked: ${error.message}`);
  const stats = statsData as Stats[] | null;
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const away = new Set((onLeave ?? []).map((l) => l.member_id as string));

  const recruits: string[] = [];
  const quiet: string[] = [];
  const pings = new Set<string>();
  for (const s of stats ?? []) {
    const p = byId.get(s.member_id);
    if (!p || p.status !== "active" || !p.joined_at || away.has(p.id)) continue;
    const joined = new Date(p.joined_at).getTime();

    if (s.attended_total === 0 && joined < now - MENTOR_NUDGE_AFTER_DAYS * DAY && joined > now - 60 * DAY) {
      if (await claim(db, "mentor_nudge", p.id)) {
        const mentor = p.mentor_id ? byId.get(p.mentor_id) : undefined;
        if (mentor?.discord_id) pings.add(mentor.discord_id);
        recruits.push(
          `• **${nameOf(p)}** joined ${discordTime(p.joined_at, "R")}, no op yet` +
            (mentor ? ` · mentor ${mention(mentor)}` : " · no mentor assigned") +
            ` · ${siteLink(`/members/${p.id}`)}`,
        );
      }
      continue;
    }

    const last = s.last_attended_at ?? p.joined_at;
    if (new Date(last).getTime() < now - CHECK_IN_AFTER_DAYS * DAY && joined < now - CHECK_IN_AFTER_DAYS * DAY) {
      // Keyed on the last op attended, so each quiet spell is reported once.
      if (await claim(db, "check_in", `${p.id}:${last.slice(0, 10)}`)) {
        const mentor = p.mentor_id ? byId.get(p.mentor_id) : undefined;
        if (mentor?.discord_id) pings.add(mentor.discord_id);
        quiet.push(
          `• **${nameOf(p)}**: last op ${s.last_attended_at ? discordTime(s.last_attended_at, "R") : "never"}` +
            (mentor ? ` · mentor ${mention(mentor)}` : "") +
            ` · ${siteLink(`/members/${p.id}`)}`,
        );
      }
    }
  }

  const sections: string[] = [];
  if (recruits.length)
    sections.push(`🧭 **Recruits without an op after ${MENTOR_NUDGE_AFTER_DAYS} days**\n${recruits.join("\n")}`);
  if (quiet.length) sections.push(`📡 **Worth a check-in: ${CHECK_IN_AFTER_DAYS}+ days without an op**\n${quiet.join("\n")}`);
  if (sections.length) await notifyLeadership(sections.join("\n\n"), [...pings]);
  return recruits.length + quiet.length;
}

type Notice = {
  id: number;
  member_id: string;
  kind: "rank" | "tier" | "status" | "slot" | "qual" | "award" | "staff" | "request";
  detail: Record<string, string | boolean | number | null>;
  created_at: string;
  discord_id: string | null;
  name: string;
  pings: boolean;
};

/** Notices older than this are dropped rather than posted late. */
const NOTICE_MAX_AGE = 3 * DAY;

/** Keeps names and labels from breaking Discord formatting. */
const plain = (v: unknown) => String(v ?? "").replace(/[*_~`|>\\]/g, "").trim();

const statusLine: Record<string, string> = {
  active: "🟢 Back on active duty",
  loa: "🌙 Marked on leave of absence",
  reserve: "📦 Moved to the reserve",
};
const tierLine: Record<string, string> = {
  member: "Unit access changed to member",
  leader: "🎖️ Joined the unit's leadership",
  admin: "🛡️ Given command (admin) access",
};

function noticeLine(n: Notice): string | null {
  const d = n.detail ?? {};
  switch (n.kind) {
    case "rank":
      return d.up
        ? `⬆️ Promoted to **${plain(d.to_name)}** (${plain(d.to)})`
        : `Rank changed to **${plain(d.to_name)}** (${plain(d.to)})`;
    case "tier":
      return tierLine[String(d.to)] ?? null;
    case "status":
      return statusLine[String(d.to)] ?? null;
    case "slot": {
      const unit = plain(d.unit_callsign || d.unit);
      const parent = d.parent && d.parent !== d.unit ? `, ${plain(d.parent)}` : "";
      return `🪖 Slotted as **${plain(d.role_name)}**${unit ? ` in ${unit}${parent}` : ""}`;
    }
    case "qual":
      return `✅ Qualified: **${plain(d.name)}**${d.code ? ` (${plain(d.code)})` : ""}`;
    case "award":
      return `🏅 Awarded the **${plain(d.name)}**`;
    case "staff": {
      const shop = isShop(d.shop) ? shops[d.shop] : null;
      if (!shop) return null;
      return `🗂️ Posted to ${shop.code} ${shop.name}${d.title ? ` as ${plain(d.title)}` : ""}`;
    }
    case "request": {
      const shop = isShop(d.shop) ? shops[d.shop].code : "HQ";
      const kind = kinds[String(d.kind) as Kind]?.title;
      return `📨 ${shop} answered your request${kind ? ` (${kind})` : ""}: <${siteLink(`/hq/requests/${Number(d.id)}`)}>`;
    }
  }
  return null;
}

/**
 * Record changes (rank, slot, qualifications, awards, staff posts, answered
 * requests), queued by database triggers in member_notices. One message per
 * member, @mentioning them unless they turned pings off on their dashboard.
 */
async function memberNotices(db: Db, now: number) {
  if (!personnelWebhook()) return 0;
  let sent = 0;
  for (let batch = 0; batch < 5; batch++) {
    const { data, error } = await db.rpc("claim_member_notices", { p_limit: 50 });
    if (error) throw new Error(`claim_member_notices: ${error.message}`);
    const notices = (data ?? []) as Notice[];
    if (!notices.length) break;

    const byMember = new Map<string, Notice[]>();
    for (const n of notices) {
      if (new Date(n.created_at).getTime() < now - NOTICE_MAX_AGE) continue;
      byMember.set(n.member_id, [...(byMember.get(n.member_id) ?? []), n]);
    }
    for (const [memberId, list] of byMember) {
      const lines = [...new Set(list.map(noticeLine).filter((l): l is string => !!l))];
      if (!lines.length) continue;
      const who = list[0];
      const ping = who.pings && who.discord_id ? who.discord_id : null;
      await notifyPersonnel(
        [
          `📋 **Record update** · ${ping ? `<@${ping}>` : `**${plain(who.name)}**`}`,
          ...lines.map((l) => `• ${l}`),
          `<${siteLink(`/members/${memberId}`)}>`,
        ].join("\n"),
        ping ? [ping] : [],
      );
      sent++;
    }
    if (notices.length < 50) break;
  }
  return sent;
}

/**
 * Posts any queued record-change notices now. Server actions that change a
 * member's record call this from after(), so the ping lands within seconds
 * rather than at the next scheduled tick. Needs SUPABASE_SECRET_KEY.
 */
export async function flushNotices() {
  const db = createServiceClient();
  if (!db || !personnelWebhook()) return;
  try {
    await memberNotices(db, Date.now());
  } catch (err) {
    console.error("flushNotices:", err);
  }
}

/** Runs every scheduled job. `db` is the service client, or null when unset. */
export async function runTick(db: Db | null, publicDb: Db | null, daily: boolean): Promise<TickResult> {
  const now = Date.now();
  const result: TickResult = {};
  const opsDb = db ?? publicDb;
  if (!opsDb) return { reason: "database not configured" };

  const ops = await upcomingOps(opsDb, now);
  const members = Boolean(process.env.DISCORD_OPS_WEBHOOK_URL);
  const leaders = Boolean(process.env.DISCORD_APPLICATIONS_WEBHOOK_URL);

  if (!db) {
    // Without the service key nothing can be deduplicated, so only the
    // daily Vercel cron posts the sign-up reminder (once a day).
    if (members && daily) result.signup_closing = await signupClosing(null, ops, now);
    result.reason = "SUPABASE_SECRET_KEY not set: only sign-up reminders ran";
    return result;
  }

  const jobs: [string, () => Promise<number>][] = [];
  if (members) {
    jobs.push(["op_hour", () => opStartingSoon(db, ops, now)]);
    jobs.push(["signup_closing", () => signupClosing(db, ops, now)]);
    jobs.push(["leave_return", () => leaveReturns(db, ops, now)]);
  }
  if (leaders) jobs.push(["drift", () => driftReport(db, now)]);
  jobs.push(["member_notices", () => memberNotices(db, now)]);
  jobs.push([
    "awards_proposed",
    async () => {
      const { data, error } = await db.rpc("propose_due_awards");
      if (error) throw new Error(`propose_due_awards: ${error.message}`);
      return Number(data ?? 0);
    },
  ]);

  for (const [name, job] of jobs) {
    try {
      result[name] = await job();
    } catch (err) {
      console.error(`tick ${name}:`, err);
      result[name] = "failed";
    }
  }
  return result;
}
