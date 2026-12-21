import Link from "next/link";
import { headers } from "next/headers";
import { resetCalendarLink } from "@/app/me/actions";
import { ActionForm } from "@/components/action-form";
import { CopyField } from "@/components/copy-field";
import { LocalTime } from "@/components/local-time";
import { getMyOps, type MyOp } from "@/lib/ops";
import { createClient } from "@/lib/supabase/server";

/** The member's own ops: what's coming up for them, and what they've attended. */
export async function MyOps({ memberId }: { memberId: string }) {
  const { upcoming, past } = await getMyOps(memberId);
  return (
    <div className="grid gap-6 @2xl:grid-cols-2">
      <div>
        <h3 className="label-mono text-accent">Coming up</h3>
        {upcoming.length ? (
          <ul className="mt-3 divide-y divide-border/60 rounded-sm border border-border bg-surface/40">
            {upcoming.map((o) => (
              <OpLine key={`u${o.id}`} op={o} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">
            Nothing yet. <Link href="/ops" className="text-accent hover:text-accent-hover">Find an op →</Link>
          </p>
        )}
      </div>
      <div>
        <h3 className="label-mono text-accent">
          Attended <span className="text-muted">· {past.length}</span>
        </h3>
        {past.length ? (
          <ul className="mt-3 max-h-80 divide-y divide-border/60 overflow-y-auto rounded-sm border border-border bg-surface/40">
            {past.map((o) => (
              <OpLine key={`p${o.id}`} op={o} past />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">Your first op will show here once attendance is taken.</p>
        )}
      </div>
    </div>
  );
}

function OpLine({ op, past = false }: { op: MyOp; past?: boolean }) {
  return (
    <li>
      <Link href={`/ops/${op.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-surface/60">
        <span className={`w-12 shrink-0 font-mono text-xs ${op.role_code ? "text-accent" : "text-muted"}`}>
          {op.role_code ?? (op.state === "reserve" ? "RES" : "—")}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{op.name}</span>
          <span className="block truncate text-xs text-muted">
            {op.unit ? `${op.unit} · ${op.role}` : op.state === "reserve" ? "Reserve list" : op.kind === "training" ? "Training" : "Operation"}
          </span>
        </span>
        <span className="shrink-0 text-right font-mono text-xs text-muted">
          <LocalTime iso={op.starts_at} withZone={false} />
          {past && op.state === "late" ? <span className="block text-warn">late</span> : null}
        </span>
      </Link>
    </li>
  );
}

/** The member's private calendar subscription link. */
export async function CalendarFeed() {
  const supabase = await createClient();
  const { data: token } = supabase ? await supabase.rpc("my_calendar_token") : { data: null };
  if (typeof token !== "string") return <p className="text-sm text-muted">Calendar links aren&apos;t available right now.</p>;
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const url = `${base}/calendar/${token}.ics`;
  const webcal = url.replace(/^https?:/, "webcal:");
  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-muted">
        Subscribe once and every op lands in your calendar app, with your slot in the notes. Changes and cancellations follow
        automatically (most apps refresh every few hours).
      </p>
      <CopyField value={url} label="Your calendar link" />
      <div className="flex flex-wrap items-center gap-3">
        <a href={webcal} className="btn-primary px-4 py-2 text-sm">Subscribe</a>
        <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} className="btn-ghost px-4 py-2 text-sm" target="_blank" rel="noreferrer">
          Add to Google Calendar
        </a>
        <ActionForm action={resetCalendarLink} submitLabel="Make a new link" buttonClassName="px-3 py-2 text-sm text-muted hover:text-text" className="!space-y-0" confirmMessage="Make a new link? The old one stops working, so you'll need to subscribe again." toast />
      </div>
      <p className="text-xs text-muted">Keep the link to yourself: anyone with it can see the op schedule and your slots. Making a new one stops the old.</p>
    </div>
  );
}
