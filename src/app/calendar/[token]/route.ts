import { calendar, siteBase } from "@/lib/ics";
import { createPublicClient } from "@/lib/supabase/public";

// A member's personal calendar feed: every op from the last 30 days on, with
// their slot. Calendar apps fetch it without signing in, so the secret token
// in the link is the key (members can replace it on their personnel file).

const token = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\.ics)?$/i;

type FeedRow = {
  id: number;
  name: string;
  starts_at: string;
  duration_min: number;
  map: string | null;
  game_mode: string | null;
  status: "published" | "completed" | "cancelled";
  updated_at: string | null;
  my_slot: string | null;
  my_response: "reserve" | "absent" | null;
};

export async function GET(request: Request, ctx: RouteContext<"/calendar/[token]">) {
  const match = token.exec((await ctx.params).token);
  const supabase = createPublicClient();
  if (!match || !supabase) return new Response("Not found", { status: 404 });

  const { data, error } = await supabase.rpc("calendar_feed", { p_token: match[1] });
  if (error) return new Response("Not available", { status: 503 });
  const rows = (data ?? []) as FeedRow[];
  // An unknown or replaced token gets an empty calendar, not an error, so
  // calendar apps don't keep retrying it.
  const body = calendar(
    rows.map((r) => ({
      ...r,
      cancelled: r.status === "cancelled",
      note: r.my_slot ? `Your slot: ${r.my_slot}` : r.my_response === "reserve" ? "You're on the reserve list." : r.my_response === "absent" ? "You marked yourself absent." : null,
    })),
    siteBase(request),
    { name: "Ravenfall operations" },
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
