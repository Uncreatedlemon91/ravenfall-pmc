import "server-only";

const LIMIT = 1900; // Discord rejects messages over 2000 characters.

/** Splits a long message on line breaks so each part fits in one post. */
function chunks(content: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (const line of content.split("\n")) {
    const piece = line.length > LIMIT ? `${line.slice(0, LIMIT - 1)}…` : line;
    if (current && current.length + 1 + piece.length > LIMIT) {
      parts.push(current);
      current = piece;
    } else {
      current = current ? `${current}\n${piece}` : piece;
    }
  }
  if (current) parts.push(current);
  return parts;
}

async function post(url: string | undefined, content: string, mentionUsers: string[] = [], imageUrl?: string) {
  if (!url) return;
  const parts = chunks(content);
  for (const [i, part] of parts.entries()) await send(url, part, mentionUsers, i === parts.length - 1 ? imageUrl : undefined);
}

async function send(url: string, content: string, mentionUsers: string[], imageUrl?: string) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Only the members named in mentionUsers are pinged; never @everyone or roles.
      body: JSON.stringify({
        content,
        allowed_mentions: { parse: [], users: mentionUsers },
        ...(imageUrl ? { embeds: [{ image: { url: imageUrl }, color: 0xf07a1a }] } : {}),
      }),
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
export async function notifyLeadership(message: string, mention: string[] = []) {
  await post(process.env.DISCORD_APPLICATIONS_WEBHOOK_URL, message, mention);
}

/**
 * Posts to the members' operations channel (DISCORD_OPS_WEBHOOK_URL), if
 * configured: ops published, slot placements and sign-up reminders.
 * `mention` lists Discord user ids that may be pinged by this message;
 * `imageUrl` (absolute) shows as a picture under it.
 */
export async function notifyMembers(message: string, mention: string[] = [], imageUrl?: string) {
  await post(process.env.DISCORD_OPS_WEBHOOK_URL, message, mention, imageUrl);
}

/**
 * Posts record-change notices (promotions, slots, qualifications…) to
 * DISCORD_PERSONNEL_WEBHOOK_URL, or to the operations channel when that is
 * not set. personnelWebhook() is undefined when neither is configured.
 */
export function personnelWebhook() {
  return process.env.DISCORD_PERSONNEL_WEBHOOK_URL || process.env.DISCORD_OPS_WEBHOOK_URL || undefined;
}

export async function notifyPersonnel(message: string, mention: string[] = []) {
  await post(personnelWebhook(), message, mention);
}

/** Discord renders <t:…> in each reader's own time zone. */
export function discordTime(iso: string, style: "F" | "R" | "f" = "F") {
  return `<t:${Math.floor(new Date(iso).getTime() / 1000)}:${style}>`;
}

/** Absolute link to a page on the site, or the bare path when the site URL is unset. */
export function siteLink(path: string) {
  return `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}${path}`;
}
