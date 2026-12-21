import "server-only";
import { isShop, kinds, shops, type Kind } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";

// The site's notification inbox. Database triggers write a row to
// member_notices when something changes for a member (see the
// 20261231000000 and 20270101000000 migrations); members read their own.

export type NoticeKind =
  | "joined" | "rank" | "tier" | "status" | "slot" | "qual" | "award" | "staff"
  | "request" | "request_reply" | "commendation" | "mentor" | "mentee";

export type Notice = {
  id: number;
  kind: NoticeKind;
  detail: Record<string, string | number | boolean | null>;
  created_at: string;
  read_at: string | null;
};

export type NoticeView = {
  /** One mark for the notice's group, shown in the icon tile. */
  tag: string;
  title: string;
  body?: string;
  href: string;
  /** Good news gets the accent colour. */
  tone: "accent" | "ok" | "plain";
};

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const statusTitle: Record<string, string> = {
  active: "You're back on active duty",
  loa: "You're marked on leave of absence",
  reserve: "You've moved to the reserve",
};
const tierTitle: Record<string, string> = {
  member: "Your access changed to member",
  leader: "You've joined the unit's leadership",
  admin: "You've been given command (admin) access",
};

/** What a notice says and where it leads. */
export function describe(n: Pick<Notice, "kind" | "detail">): NoticeView {
  const d = n.detail ?? {};
  switch (n.kind) {
    case "joined":
      return { tag: "RF", title: "Welcome to Ravenfall", body: "Your application was approved. Start with the checklist on your dashboard.", href: "/me", tone: "accent" };
    case "rank":
      return d.up
        ? { tag: str(d.to), title: `Promoted to ${str(d.to_name)}`, body: "Your new rank is on your personnel file.", href: "/me#rank-history", tone: "accent" }
        : { tag: str(d.to), title: `Your rank changed to ${str(d.to_name)}`, href: "/me#rank-history", tone: "plain" };
    case "tier":
      return { tag: "HQ", title: tierTitle[str(d.to)] ?? "Your access changed", href: "/me", tone: d.to === "member" ? "plain" : "accent" };
    case "status":
      return { tag: "ST", title: statusTitle[str(d.to)] ?? "Your status changed", href: "/me", tone: "plain" };
    case "slot": {
      const unit = str(d.unit_callsign || d.unit);
      const parent = d.parent && d.parent !== d.unit ? `, ${str(d.parent)}` : "";
      return {
        tag: str(d.role) || "SL",
        title: `You're slotted as ${str(d.role_name)}`,
        body: unit ? `${unit}${parent}` : undefined,
        href: "/orbat",
        tone: "accent",
      };
    }
    case "qual":
      return { tag: str(d.code) || "Q", title: `Qualified: ${str(d.name)}`, body: "It's on your record, and slots that need it are open to you.", href: "/me#qualifications", tone: "ok" };
    case "award":
      return { tag: "AW", title: `Awarded the ${str(d.name)}`, href: "/me#awards", tone: "accent" };
    case "staff": {
      const shop = isShop(d.shop) ? shops[d.shop] : null;
      return {
        tag: shop?.code ?? "HQ",
        title: `Posted to ${shop ? `${shop.code} ${shop.name}` : "staff"}${d.title ? ` as ${str(d.title)}` : ""}`,
        body: "You can now work your shop's request queue.",
        href: shop ? `/hq/${d.shop}` : "/hq",
        tone: "accent",
      };
    }
    case "request":
    case "request_reply": {
      const shop = isShop(d.shop) ? shops[d.shop].code : "HQ";
      const kind = kinds[str(d.kind) as Kind]?.title || "request";
      return {
        tag: shop,
        title: n.kind === "request" ? `${shop} has decided your ${kind.toLowerCase()}` : `${shop} replied to your ${kind.toLowerCase()}`,
        href: `/hq/requests/${Number(d.id)}`,
        tone: "plain",
      };
    }
    case "commendation":
      return {
        tag: "CM",
        title: `${str(d.from) || "A teammate"} commended you${d.op ? ` for ${str(d.op)}` : ""}`,
        body: d.note ? `“${str(d.note)}”` : undefined,
        href: d.op_id ? `/ops/${Number(d.op_id)}#debrief` : "/me",
        tone: "accent",
      };
    case "mentor":
      return { tag: "MT", title: `${str(d.name)} is your mentor`, body: "Say hello on Discord: they'll help you through your first ops.", href: d.mentor_id ? `/members/${str(d.mentor_id)}` : "/me", tone: "plain" };
    case "mentee":
      return { tag: "MT", title: `You're mentoring ${str(d.name)}`, body: "Help them to their first op.", href: d.member_id ? `/members/${str(d.member_id)}` : "/me", tone: "plain" };
  }
  return { tag: "··", title: "Update", href: "/me", tone: "plain" };
}

/** The signed-in member's notices, newest first. */
export async function getNotices(limit = 100): Promise<Notice[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("member_notices")
    .select("id, kind, detail, created_at, read_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit)
    .overrideTypes<Notice[], { merge: false }>();
  if (error) {
    console.error("getNotices:", error.message);
    return [];
  }
  return data ?? [];
}

/** How many of the signed-in member's notices are unread. */
export async function unreadCount(): Promise<number> {
  const supabase = await createClient();
  if (!supabase) return 0;
  const { count } = await supabase.from("member_notices").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

/** How many of these notices arrived in the last `days` days. */
export function arrivedWithin(notices: Pick<Notice, "created_at">[], days: number) {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  return notices.filter((n) => new Date(n.created_at).getTime() > since).length;
}
