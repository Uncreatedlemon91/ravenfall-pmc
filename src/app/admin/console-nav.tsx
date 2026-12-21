"use client";

import { NavLink } from "@/components/nav-link";

export type ConsoleCounts = Partial<Record<"applications" | "approvals" | "attendance" | "media" | "requests", number>>;

const nav = [
  { href: "/admin/applications", label: "Applications", count: "applications" },
  { href: "/admin/orbat", label: "ORBAT" },
  { href: "/admin/approvals", label: "Approvals", count: "approvals" },
  { href: "/hq", label: "HQ requests", count: "requests" },
  { href: "/admin/attendance", label: "Attendance", count: "attendance" },
  { href: "/admin/media", label: "Media", count: "media" },
  { href: "/admin/handbook", label: "Handbook" },
  { href: "/admin/catalogue", label: "Catalogue" },
] as const;

/** Console tabs: the current one is highlighted, and tabs with work waiting show a count. */
export function ConsoleNav({ counts = {} }: { counts?: ConsoleCounts }) {
  return (
    <nav aria-label="Console" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {nav.map((n) => {
        const count = "count" in n ? (counts[n.count] ?? 0) : 0;
        return (
          <NavLink
            key={n.href}
            href={n.href}
            className="btn shrink-0 border px-4 py-2"
            activeClassName="border-accent bg-accent/10 text-text"
            inactiveClassName="border-border text-muted hover:border-muted hover:bg-surface-2 hover:text-text"
          >
            {n.label}
            {count > 0 ? (
              <span className="rounded-full bg-accent px-1.5 py-px font-mono text-[11px] leading-4 tracking-normal text-bg" aria-label={`${count} waiting`}>
                {count}
              </span>
            ) : null}
          </NavLink>
        );
      })}
    </nav>
  );
}
