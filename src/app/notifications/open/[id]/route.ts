import { redirect } from "next/navigation";
import { describe, type Notice } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

// Opening a notice marks it read, then goes where it points. Members can
// only read and mark their own (row-level security and mark_notices_read).
export async function GET(_request: Request, { params }: RouteContext<"/notifications/open/[id]">) {
  const id = Number((await params).id);
  const supabase = await createClient();
  if (!supabase || !Number.isInteger(id) || id <= 0) redirect("/notifications");
  const { data } = await supabase
    .from("member_notices")
    .select("kind, detail")
    .eq("id", id)
    .maybeSingle<Pick<Notice, "kind" | "detail">>();
  if (!data) redirect("/notifications");
  await supabase.rpc("mark_notices_read", { p_ids: [id] });
  redirect(describe(data).href);
}
