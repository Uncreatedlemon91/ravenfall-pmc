import "server-only";

// Builds iCalendar files for ops: one op ("Add to calendar") or a member's
// whole schedule (the subscription feed).

export type IcsOp = {
  id: number;
  name: string;
  starts_at: string;
  duration_min: number;
  map: string | null;
  game_mode: string | null;
  cancelled?: boolean;
  /** Bumps the event's sequence so calendar apps pick up changes. */
  updated_at?: string | null;
  /** Extra line for the description, e.g. the member's slot. */
  note?: string | null;
};

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

function event(op: IcsOp, base: string, alarm: boolean) {
  const url = `${base}/ops/${op.id}`;
  const start = new Date(op.starts_at);
  const end = new Date(start.getTime() + op.duration_min * 60_000);
  const where = [op.map, op.game_mode].filter(Boolean).join(" · ");
  const updated = op.updated_at ? new Date(op.updated_at) : null;
  const description = [op.note, op.cancelled ? "This operation was cancelled." : `Ravenfall operation. Briefing and slots: ${url}`]
    .filter(Boolean)
    .join("\n");
  return [
    "BEGIN:VEVENT",
    `UID:op-${op.id}@ravenfall`,
    `DTSTAMP:${stamp(new Date())}`,
    ...(updated ? [`LAST-MODIFIED:${stamp(updated)}`, `SEQUENCE:${Math.floor(updated.getTime() / 1000) % 2_000_000_000}`] : []),
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(`${op.cancelled ? "Cancelled: " : ""}Ravenfall: ${op.name}`)}`,
    ...(where ? [`LOCATION:${escape(`Bellum · ${where}`)}`] : []),
    `DESCRIPTION:${escape(description)}`,
    `URL:${url}`,
    ...(op.cancelled ? ["STATUS:CANCELLED"] : ["STATUS:CONFIRMED"]),
    ...(alarm && !op.cancelled
      ? ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Ravenfall op starts in 30 minutes", "TRIGGER:-PT30M", "END:VALARM"]
      : []),
    "END:VEVENT",
  ];
}

export function calendar(ops: IcsOp[], base: string, opts: { name?: string; alarm?: boolean } = {}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ravenfall PMC//Operations//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(opts.name ? [`X-WR-CALNAME:${escape(opts.name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"] : []),
    ...ops.flatMap((op) => event(op, base, opts.alarm ?? true)),
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

export function siteBase(request: Request) {
  return process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
}
