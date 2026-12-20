import { createPublicClient } from "@/lib/supabase/public";

// "Add to calendar": an .ics file for one published operation. Uses the
// public schedule, so it works from the landing page and the op page alike.

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export async function GET(request: Request, ctx: RouteContext<"/ops/[id]/calendar">) {
  const id = Number((await ctx.params).id);
  const supabase = createPublicClient();
  if (!Number.isInteger(id) || id <= 0 || !supabase) return new Response("Not found", { status: 404 });

  const { data: op } = await supabase
    .from("public_ops")
    .select("id, name, starts_at, duration_min, map, game_mode")
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle<{ id: number; name: string; starts_at: string; duration_min: number; map: string | null; game_mode: string | null }>();
  if (!op) return new Response("Not found", { status: 404 });

  const base = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  const url = `${base}/ops/${op.id}`;
  const start = new Date(op.starts_at);
  const end = new Date(start.getTime() + op.duration_min * 60_000);
  const where = [op.map, op.game_mode].filter(Boolean).join(" · ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ravenfall PMC//Operations//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:op-${op.id}@ravenfall`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(`Ravenfall: ${op.name}`)}`,
    ...(where ? [`LOCATION:${escape(`Bellum · ${where}`)}`] : []),
    `DESCRIPTION:${escape(`Ravenfall operation. Claim your slot: ${url}`)}`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Ravenfall op starts in 30 minutes",
    "TRIGGER:-PT30M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="ravenfall-op-${op.id}.ics"`,
      "Cache-Control": "public, max-age=300",
    },
  });
}
