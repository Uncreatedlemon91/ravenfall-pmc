import Link from "next/link";
import { commsName } from "@/content/nav";
import { myChannels } from "@/lib/comms";

const MAX = 5;

/**
 * The dashboard's way into The Net: your mentor chat (or your mentees'),
 * then the channels with something new, else the busiest ones.
 */
export async function NetCard() {
  const channels = (await myChannels()).filter((c) => !c.archived);
  if (!channels.length) return null;
  const mentor = channels.filter((c) => c.kind === "mentor");
  const rest = channels
    .filter((c) => c.kind !== "mentor")
    .sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || (b.last_at ?? "").localeCompare(a.last_at ?? ""))
    .slice(0, MAX);
  const unread = channels.reduce((n, c) => n + c.unread, 0);

  return (
    <div className="grid gap-px overflow-hidden rounded-sm border border-border bg-border md:grid-cols-[1fr_1.4fr]">
      <div className="bg-bg p-6">
        <p className="label-mono text-accent">{unread ? `${unread} unread` : "All caught up"}</p>
        <p className="mt-3 text-sm text-muted">
          The unit&apos;s own chat: the whole platoon, your squad, and a net for every op you sign up for.
        </p>
        {mentor.map((c) => (
          <Link
            key={c.id}
            href={`/comms/${c.id}`}
            className="mt-4 flex items-center justify-between gap-3 rounded-sm border border-accent/50 bg-accent/5 px-4 py-3 transition-colors hover:bg-accent/10"
          >
            <span>
              <span className="label-mono block text-accent">{c.name.startsWith("Mentor") ? "Message your mentor" : "Your mentee"}</span>
              <span className="font-display text-sm uppercase tracking-[0.12em]">{c.name.replace(/^Ment(or|ee) · /, "")}</span>
            </span>
            {c.unread ? <Badge n={c.unread} /> : <span aria-hidden className="text-accent">→</span>}
          </Link>
        ))}
        <Link href="/comms" className="btn-ghost mt-4 px-4 py-2">
          Open {commsName}
        </Link>
      </div>
      <ul className="bg-bg py-2" aria-label="Channels">
        {rest.map((c) => (
          <li key={c.id}>
            <Link href={`/comms/${c.id}`} className="flex items-center justify-between gap-3 px-6 py-2.5 transition-colors hover:bg-surface/60">
              <span className={`truncate font-display text-sm uppercase tracking-[0.12em] ${c.unread ? "text-text" : "text-muted"}`}>{c.name}</span>
              {c.unread ? <Badge n={c.unread} /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Badge({ n }: { n: number }) {
  return (
    <span className="min-w-5 shrink-0 rounded-sm bg-accent px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold text-bg">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}
