import { runTick } from "@/lib/notifier";
import { createPublicClient } from "@/lib/supabase/public";
import { createServiceClient } from "@/lib/supabase/service";

// Scheduled jobs: op-starting pings, sign-up reminders, welcome-backs,
// leadership check-in reports and automatic award proposals.
//
// Called every ~10 minutes by .github/workflows/tick.yml, and once a day by
// Vercel (vercel.json → crons, with ?daily=1) as a fallback. Both send
// "Authorization: Bearer $CRON_SECRET"; anyone else is refused.

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const daily = new URL(request.url).searchParams.has("daily");
  try {
    return Response.json(await runTick(createServiceClient(), createPublicClient(), daily));
  } catch (err) {
    console.error("tick:", err);
    return Response.json({ error: "tick failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
