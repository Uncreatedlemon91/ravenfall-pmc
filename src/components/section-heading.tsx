import type { ReactNode } from "react";

/**
 * A numbered section title in the site's style: a rule above, the number in
 * accent mono, the title in display type, and anything else (a count, an
 * action) on the right.
 */
export function SectionHeading({ id, n, aside, children }: { id?: string; n?: number; aside?: ReactNode; children: ReactNode }) {
  return (
    <div data-reveal className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-t border-border pt-5">
      <h2 id={id} className="flex items-baseline gap-3">
        {n ? (
          <span className="font-mono text-xs text-accent" aria-hidden>
            {String(n).padStart(2, "0")}
          </span>
        ) : null}
        <span className="display text-2xl">{children}</span>
      </h2>
      {aside}
    </div>
  );
}

/** The line under a console tab: what this view shows, with its actions on the right. */
export function ConsoleBar({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      {children ? <div className="max-w-3xl text-sm text-muted">{children}</div> : <span />}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
