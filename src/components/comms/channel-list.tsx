"use client";

import Link, { useLinkStatus } from "next/link";
import { LocalTime } from "@/components/local-time";
import type { Channel } from "@/lib/comms-shared";

const groups: { title: string; test: (c: Channel) => boolean; folded?: boolean }[] = [
  { title: "Platoon", test: (c) => c.kind === "platoon" || c.kind === "recruits" },
  { title: "Mentor", test: (c) => c.kind === "mentor" && !c.archived },
  { title: "Operations", test: (c) => c.kind === "op" && !c.archived },
  { title: "Squads", test: (c) => c.kind === "squad" },
  { title: "Command", test: (c) => c.kind === "leaders" },
  { title: "Closed", test: (c) => c.archived, folded: true },
];

const tags: Record<Channel["kind"], string> = { platoon: "PL", recruits: "RC", mentor: "MN", op: "OP", squad: "SQ", leaders: "CN" };
const tag = (c: Channel) => tags[c.kind];

/** The member's channels, grouped, with unread counts. */
export function ChannelList({ channels, active }: { channels: Channel[]; active?: number }) {
  return (
    <nav aria-label="Channels" className="space-y-6">
      {groups.map(({ title, test, folded }) => {
        const list = channels.filter(test);
        if (!list.length) return null;
        const items = (
          <ul className="space-y-0.5">
            {list.map((c) => (
              <li key={c.id}>
                <ChannelLink c={c} current={c.id === active} />
              </li>
            ))}
          </ul>
        );
        return folded ? (
          // Closed op nets and mentor chats: out of the way until wanted.
          <details key={title} open={list.some((c) => c.id === active)} className="group/closed">
            <summary className="label-mono flex cursor-pointer list-none items-center gap-2 px-3 pb-2 text-muted hover:text-text">
              <span aria-hidden className="transition-transform group-open/closed:rotate-90">›</span>
              {title} ({list.length})
            </summary>
            {items}
          </details>
        ) : (
          <div key={title}>
            <p className="label-mono px-3 pb-2 text-muted">{title}</p>
            {items}
          </div>
        );
      })}
    </nav>
  );
}

function ChannelLink({ c, current }: { c: Channel; current: boolean }) {
  return (
    <Link
      href={`/comms/${c.id}`}
      aria-current={current ? "page" : undefined}
      className={`group relative flex items-center gap-3 rounded-sm px-3 py-2.5 transition-colors ${
        current ? "bg-surface-2 text-text" : "text-muted hover:bg-surface/70 hover:text-text"
      } ${c.archived ? "opacity-70" : ""}`}
    >
      <span aria-hidden className={`absolute inset-y-1 left-0 w-0.5 origin-top bg-accent transition-transform ${current ? "scale-y-100" : "scale-y-0 group-hover:scale-y-100"}`} />
      <span aria-hidden className={`w-6 shrink-0 font-mono text-[10px] ${current || c.unread ? "text-accent" : "text-muted/70"}`}>
        {tag(c)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-display text-sm uppercase tracking-[0.12em] ${c.unread ? "font-semibold text-text" : ""}`}>{c.name}</span>
        {c.kind === "op" && c.starts_at ? (
          <span className="block truncate text-xs text-muted/80">
            <LocalTime iso={c.starts_at} withZone={false} />
          </span>
        ) : null}
      </span>
      <Pending />
      {c.unread ? (
        <span className="min-w-5 rounded-sm bg-accent px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold text-bg">
          {c.unread > 99 ? "99+" : c.unread}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}

/** A small sweep under the link while its channel loads. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="absolute inset-x-3 bottom-0 h-px overflow-hidden bg-accent/20"><span className="comms-pending block h-px w-1/3 bg-accent" /></span> : null;
}
