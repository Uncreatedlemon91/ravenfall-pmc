import "server-only";

async function post(url: string | undefined, content: string, mentionUsers: string[] = []) {
  if (!url) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Only the members named in mentionUsers are pinged; never @everyone or roles.
      body: JSON.stringify({ content, allowed_mentions: { parse: [], users: mentionUsers } }),
    });
    if (!res.ok) console.error("Discord webhook failed:", res.status);
  } catch (err) {
    console.error("Discord webhook error:", err);
  }
}

/**
 * Posts a short notice to a Discord channel webhook, if one is configured
 * (DISCORD_APPLICATIONS_WEBHOOK_URL, server-side only). Failures are logged,
 * never shown to the visitor.
 */
export async function notifyLeadership(message: string) {
  await post(process.env.DISCORD_APPLICATIONS_WEBHOOK_URL, message);
}

/**
 * Posts to the members' operations channel (DISCORD_OPS_WEBHOOK_URL), if
 * configured: ops published, slot placements and sign-up reminders.
 * `mention` lists Discord user ids that may be pinged by this message.
 */
export async function notifyMembers(message: string, mention: string[] = []) {
  await post(process.env.DISCORD_OPS_WEBHOOK_URL, message, mention);
}

/** Discord renders <t:…> in each reader's own time zone. */
export function discordTime(iso: string, style: "F" | "R" | "f" = "F") {
  return `<t:${Math.floor(new Date(iso).getTime() / 1000)}:${style}>`;
}

/** Absolute link to a page on the site, or the bare path when the site URL is unset. */
export function siteLink(path: string) {
  return `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}${path}`;
}
