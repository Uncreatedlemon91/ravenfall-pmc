import "server-only";

/**
 * Posts a short notice to a Discord channel webhook, if one is configured
 * (DISCORD_APPLICATIONS_WEBHOOK_URL, server-side only). Failures are logged,
 * never shown to the visitor.
 */
export async function notifyLeadership(message: string) {
  const url = process.env.DISCORD_APPLICATIONS_WEBHOOK_URL;
  if (!url) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: message, allowed_mentions: { parse: [] } }),
    });
    if (!res.ok) console.error("Discord webhook failed:", res.status);
  } catch (err) {
    console.error("Discord webhook error:", err);
  }
}
