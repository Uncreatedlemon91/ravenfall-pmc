import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import type { Channel } from "@/lib/comms-shared";

const groups: { title: string; test: (c: Channel) => boolean }[] = [
  { title: "Operations", test: (c) => c.kind === "op" && !c.archived },
  { title: "Squads", test: (c) => c.kind === "squad" },
  { title: "Leadership", test: (c) => c.kind === "leaders" },
  { title: "Closed ops", test: (c) => c.kind === "op" && c.archived },
];

const tag = (c: Channel) => (c.kind === "op" ? "OP" : c.kind === "squad" ? "SQ" : "LD");

/** The member's channels, grouped, with unread counts. */
export function ChannelList({ channels, active }: { channels: Channel[]; active?: number }) {
  return (
    <nav aria-label="Channels" className="space-y-6">
      {groups.map(({ title, test }) => {
        const list = channels.filter(test);
        if (!list.length) return null;
        return (
          <div key={title}>
            <p className="label-mono px-3 pb-2 text-muted">{title}</p>
            <ul className="space-y-0.5">
              {list.map((c) => {
                const current = c.id === active;
                return (
                  <li key={c.id}>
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
                      {c.unread ? (
                        <span className="min-w-5 rounded-sm bg-accent px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold text-bg">
                          {c.unread > 99 ? "99+" : c.unread}
                          <span className="sr-only"> unread</span>
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
