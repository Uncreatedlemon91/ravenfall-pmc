import { discordTime, notifyMembers, siteLink } from "@/lib/discord";
import { createPublicClient } from "@/lib/supabase/public";

// Daily job (vercel.json → crons): reminds the members' Discord channel about
// every published op whose sign-up closes in the next 24 hours. Vercel calls
// it with "Authorization: Bearer $CRON_SECRET"; anyone else is refused.

const WINDOW_MS = 24 * 60 * 60 * 1000;

type Row = { id: number; name: string; starts_at: string; signup_cutoff: string | null; slots_open: number; slots_total: number };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const supabase = createPublicClient();
  if (!supabase) return Response.json({ reminded: 0, reason: "database not configured" });

  const now = Date.now();
  const { data, error } = await supabase
    .from("public_ops")
    .select("id, name, starts_at, signup_cutoff, slots_open, slots_total")
    .eq("status", "published")
    .gt("starts_at", new Date(now).toISOString())
    .order("starts_at")
    .overrideTypes<Row[], { merge: false }>();
  if (error) {
    console.error("op-reminders:", error.message);
    return Response.json({ error: "query failed" }, { status: 500 });
  }

  const due = (data ?? []).filter((op) => {
    const closes = new Date(op.signup_cutoff ?? op.starts_at).getTime();
    return closes > now && closes <= now + WINDOW_MS;
  });
  for (const op of due) {
    const closes = op.signup_cutoff ?? op.starts_at;
    await notifyMembers(
      [
        `⏰ **Sign-up for ${op.name} closes ${discordTime(closes, "R")}**`,
        `Op starts ${discordTime(op.starts_at)} · ${op.slots_open}/${op.slots_total} slots open`,
        `Claim your slot: ${siteLink(`/ops/${op.id}`)}`,
      ].join("\n"),
    );
  }
  return Response.json({ reminded: due.length });
}
