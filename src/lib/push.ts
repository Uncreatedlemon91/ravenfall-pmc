import "server-only";
import webpush from "web-push";
import { describe, type Notice } from "@/lib/notifications";
import { createServiceClient } from "@/lib/supabase/service";

// Browser push for The Net: mentions and mentor-chat messages reach a
// member's phone or desktop even when the site isn't open.
//
// Needs NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and
// SUPABASE_SECRET_KEY. Without them nothing is pushed and the inbox still
// works as before.

export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.SUPABASE_SECRET_KEY);
}

type Sub = { id: number; member_id: string; endpoint: string; p256dh: string; auth: string };

/**
 * Sends every mention and mentor message the database has queued but not
 * yet pushed. Each notice is claimed once, so calling this often (after
 * each message) is safe.
 */
export async function pushPending(): Promise<number> {
  if (!pushConfigured()) return 0;
  const db = createServiceClient();
  if (!db) return 0;
  const { data: notices, error } = await db.rpc("claim_push_notices");
  if (error || !notices?.length) return 0;
  const rows = notices as { id: number; member_id: string; kind: Notice["kind"]; detail: Notice["detail"] }[];

  const { data: subs } = await db
    .from("push_subscriptions")
    .select("id, member_id, endpoint, p256dh, auth")
    .in("member_id", [...new Set(rows.map((n) => n.member_id))]);
  if (!subs?.length) return 0;

  webpush.setVapidDetails(
    process.env.NEXT_PUBLIC_SITE_URL || "https://ravenfall.example",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const gone: number[] = [];
  let sent = 0;
  await Promise.all(
    rows.flatMap((n) => {
      const view = describe(n);
      const payload = JSON.stringify({
        title: view.title,
        body: view.body ?? "",
        url: `/notifications/open/${n.id}`,
        tag: `net-${n.detail.channel_id ?? n.id}`,
      });
      return (subs as Sub[])
        .filter((s) => s.member_id === n.member_id)
        .map((s) =>
          webpush
            .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: "high" })
            .then(() => void sent++)
            .catch((e: { statusCode?: number }) => {
              // The browser dropped the subscription: forget it.
              if (e.statusCode === 404 || e.statusCode === 410) gone.push(s.id);
              else console.error("push:", e.statusCode ?? e);
            }),
        );
    }),
  );
  if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
  return sent;
}
