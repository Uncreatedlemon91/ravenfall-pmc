import { pushPending } from "@/lib/push";
import { createClient } from "@/lib/supabase/server";

// Called by the browser right after it posts a message that may have
// queued alerts (a mention, a mentor-chat message). Sends whatever the
// database queued; it never takes message content from the request.
export async function POST() {
  const supabase = await createClient();
  const { data } = supabase ? await supabase.auth.getClaims() : { data: null };
  if (!data?.claims.sub) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json({ sent: await pushPending() });
  } catch (err) {
    console.error("push:", err);
    return Response.json({ sent: 0 }, { status: 500 });
  }
}
