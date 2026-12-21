import { calendar, siteBase } from "@/lib/ics";
import { createPublicClient } from "@/lib/supabase/public";

// "Add to calendar": an .ics file for one published operation. Uses the
// public schedule, so it works from the landing page and the op page alike.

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

  return new Response(calendar([op], siteBase(request)), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="ravenfall-op-${op.id}.ics"`,
      "Cache-Control": "public, max-age=300",
    },
  });
}
