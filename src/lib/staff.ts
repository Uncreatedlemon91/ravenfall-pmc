import "server-only";
import { createClient } from "@/lib/supabase/server";

// The unit's staff shops and the requests each one handles. The database
// (submit_request, decide_request) holds the same list and enforces it.

export type Shop = "s1" | "s3" | "s6";
/** `art` names the shop's wallpaper (public/wallpapers/<art>.webp). */
export const shops: Record<Shop, { code: string; name: string; blurb: string; art: string }> = {
  s1: { code: "S1", name: "Personnel", art: "handshake", blurb: "Slots and transfers, reserve and separation, promotion reviews and your service record." },
  s3: { code: "S3", name: "Operations & Training", art: "bunker", blurb: "Courses, qualification check rides and ideas for operations." },
  s6: { code: "S6", name: "Communications", art: "smoke", blurb: "Discord roles and channels, problems with this site, and suggestions." },
};
export const hqArt = "rays";
export const shopOrder: Shop[] = ["s1", "s3", "s6"];
export const isShop = (v: unknown): v is Shop => v === "s1" || v === "s3" || v === "s6";

/** What the request form asks for, beyond a title and details. */
export type Field = "slot" | "status" | "qualification" | "none";

export type Kind =
  | "transfer" | "status" | "promotion" | "records" | "s1_other"
  | "training" | "evaluation" | "op_proposal" | "s3_other"
  | "discord" | "website" | "suggestion";

export const kinds: Record<Kind, { shop: Shop; label: string; help: string; field: Field; effect?: string; title: string }> = {
  transfer: {
    shop: "s1", label: "Slot change or transfer", field: "slot", title: "Transfer request",
    help: "Ask to move to a vacant slot in the ORBAT: another fireteam, squad or role.",
    effect: "When approved you move into the slot straight away.",
  },
  status: {
    shop: "s1", label: "Reserve, return or separation", field: "status", title: "Status change",
    help: "Go to the reserve for a while, come back to active duty, or leave the unit. For a short absence, log leave on your dashboard instead.",
    effect: "Command (the Platoon Leader or Platoon Sergeant) signs these off.",
  },
  promotion: {
    shop: "s1", label: "Promotion review", field: "none", title: "Promotion review",
    help: "Ask S1 to review you for the next rank. Say what you have done since your last promotion.",
    effect: "If S1 agrees it goes to command; you need the qualifications the rank requires.",
  },
  records: {
    shop: "s1", label: "Record correction", field: "none", title: "Record correction",
    help: "Missing attendance, a qualification or award that is not on your record, or a wrong join date.",
  },
  s1_other: { shop: "s1", label: "Something else", field: "none", title: "", help: "Any other personnel matter." },
  training: {
    shop: "s3", label: "Training request", field: "qualification", title: "Training request",
    help: "Ask for a course in a qualification you want. Say when you can usually attend.",
  },
  evaluation: {
    shop: "s3", label: "Qualification check ride", field: "qualification", title: "Check ride",
    help: "You already know the role and want to be assessed for the qualification.",
    effect: "When approved the qualification goes on your record (signed off by command).",
  },
  op_proposal: {
    shop: "s3", label: "Operation idea", field: "none", title: "Operation idea",
    help: "Pitch an operation: game mode, map, the situation and what makes it interesting.",
  },
  s3_other: { shop: "s3", label: "Something else", field: "none", title: "", help: "Any other operations or training matter." },
  discord: {
    shop: "s6", label: "Discord roles or access", field: "none", title: "Discord access",
    help: "Missing a role or channel, or your Discord name changed.",
  },
  website: {
    shop: "s6", label: "Website problem", field: "none", title: "Website problem",
    help: "Something on this site is broken or wrong. Say what page and what you expected.",
  },
  suggestion: {
    shop: "s6", label: "Suggestion", field: "none", title: "Suggestion",
    help: "An idea to improve the unit, its Discord or this site.",
  },
};
export const isKind = (v: unknown): v is Kind => typeof v === "string" && v in kinds;
export const kindsOf = (shop: Shop) => (Object.keys(kinds) as Kind[]).filter((k) => kinds[k].shop === shop);

export type RequestStatus = "open" | "in_progress" | "escalated" | "approved" | "denied" | "withdrawn";
export const openStatuses: RequestStatus[] = ["open", "in_progress", "escalated"];
export const statusLabel: Record<RequestStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  escalated: "With command",
  approved: "Approved",
  denied: "Closed",
  withdrawn: "Withdrawn",
};

type Person = { id: string; callsign: string | null; discord_name: string; avatar_url?: string | null; rank: { code: string } | null };
export const personName = (p: Person | null | undefined) =>
  p ? `${p.rank?.code ? p.rank.code + " " : ""}${p.callsign ?? p.discord_name}` : "Unknown";

export type RequestRow = {
  id: number;
  kind: Kind;
  shop: Shop;
  subject: string;
  details: string | null;
  payload: { slot_id?: number; status?: string; rank_id?: number; qualification_id?: number };
  status: RequestStatus;
  outcome: string | null;
  decision_note: string | null;
  created_at: string;
  updated_at: string;
  decided_at: string | null;
  requester: Person | null;
  assignee: Person | null;
  decider: Person | null;
};

const person = "id, callsign, discord_name, avatar_url, rank:ranks(code)";
const requestSelect = `id, kind, shop, subject, details, payload, status, outcome, decision_note, created_at, updated_at, decided_at,
  requester:profiles!requests_requester_id_fkey(${person}),
  assignee:profiles!requests_assignee_id_fkey(${person}),
  decider:profiles!requests_decided_by_fkey(${person})`;

export type Comment = { id: number; body: string; internal: boolean; created_at: string; author: Person | null };

/** A member's own requests, newest first. */
export async function getMyRequests(userId: string): Promise<RequestRow[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("requests")
    .select(requestSelect)
    .eq("requester_id", userId)
    .order("updated_at", { ascending: false })
    .limit(30)
    .overrideTypes<RequestRow[], { merge: false }>();
  if (error) console.error("getMyRequests:", error.message);
  return data ?? [];
}

/** A shop's queue: open ones (oldest first) or the most recently closed. */
export async function getQueue(shop: Shop, view: "open" | "closed"): Promise<RequestRow[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const q = supabase.from("requests").select(requestSelect).eq("shop", shop);
  const { data, error } = await (view === "open"
    ? q.in("status", openStatuses).order("created_at", { ascending: true })
    : q.not("status", "in", `(${openStatuses.join(",")})`).order("updated_at", { ascending: false }).limit(50)
  ).overrideTypes<RequestRow[], { merge: false }>();
  if (error) console.error("getQueue:", error.message);
  return data ?? [];
}

/** Open request counts per shop, for the shops this viewer can see. */
export async function getOpenCounts(): Promise<Record<Shop, number>> {
  const counts: Record<Shop, number> = { s1: 0, s3: 0, s6: 0 };
  const supabase = await createClient();
  if (!supabase) return counts;
  const { data } = await supabase.from("requests").select("shop").in("status", openStatuses);
  for (const r of (data ?? []) as { shop: Shop }[]) counts[r.shop]++;
  return counts;
}

export async function getRequest(id: number): Promise<{ request: RequestRow; comments: Comment[] } | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const [{ data: request }, { data: comments }] = await Promise.all([
    supabase.from("requests").select(requestSelect).eq("id", id).maybeSingle().overrideTypes<RequestRow, { merge: false }>(),
    supabase
      .from("request_comments")
      .select(`id, body, internal, created_at, author:profiles!request_comments_author_id_fkey(${person})`)
      .eq("request_id", id)
      .order("created_at")
      .overrideTypes<Comment[], { merge: false }>(),
  ]);
  return request ? { request, comments: comments ?? [] } : null;
}

export type StaffMember = { shop: Shop; title: string | null; member: Person & { discord_id: string | null } };

export async function getStaff(): Promise<StaffMember[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("staff_assignments")
    .select(`shop, title, member:profiles!staff_assignments_member_id_fkey(${person}, discord_id)`)
    .order("created_at")
    .overrideTypes<StaffMember[], { merge: false }>();
  if (error) console.error("getStaff:", error.message);
  return data ?? [];
}

/** The shops this person works: all of them for leaders, else their posts. */
export function staffShops(viewer: { id: string; tier: string }, staff: StaffMember[]): Shop[] {
  if (viewer.tier === "leader" || viewer.tier === "admin") return shopOrder;
  return shopOrder.filter((s) => staff.some((x) => x.shop === s && x.member.id === viewer.id));
}
