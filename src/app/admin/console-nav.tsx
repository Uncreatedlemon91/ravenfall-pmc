"use client";

import { usePathname } from "next/navigation";
import { NavLink } from "@/components/nav-link";

export type ConsoleCounts = Partial<Record<"applications" | "approvals" | "attendance" | "media" | "requests", number>>;

const nav = [
  { href: "/admin/applications", label: "Applications", count: "applications", lead: "Enlistment applications: read them, comment, and accept or decline." },
  { href: "/admin/orbat", label: "ORBAT", title: "ORBAT editor", lead: "Units, slots and who holds them. Slots can require qualifications." },
  { href: "/admin/approvals", label: "Approvals", count: "approvals", lead: "Qualifications, awards and rank changes proposed by leaders, waiting for sign-off." },
  { href: "/hq", label: "HQ requests", count: "requests" },
  { href: "/admin/attendance", label: "Attendance", count: "attendance", lead: "Who has been turning up, who has gone quiet, and ops still waiting for their sheet." },
  { href: "/admin/readiness", label: "Readiness", lead: "Who is ready for their next rank, and which qualifications the ORBAT is short of." },
  { href: "/admin/media", label: "Media", count: "media", lead: "Footage members have submitted for the public gallery." },
  { href: "/admin/handbook", label: "Handbook", lead: "SOPs and guides, their quizzes, and the qualifications they lead to." },
  { href: "/admin/catalogue", label: "Catalogue", lead: "Qualifications, awards, and what each role and rank needs." },
  { href: "/admin/log", label: "Log", title: "Change log", lead: "Who changed what: ranks, slots, statuses, approvals and op changes." },
] as const;

const num = (i: number) => String(i + 1).padStart(2, "0");

function useCurrent() {
  const pathname = usePathname();
  const i = nav.findIndex((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
  return i < 0 ? null : { ...nav[i], n: num(i), sub: pathname !== nav[i].href };
}

/**
 * Console tabs in the header's numbered style: the current tab carries an
 * accent bar, and tabs with work waiting show a count.
 */
export function ConsoleNav({ counts = {} }: { counts?: ConsoleCounts }) {
  return (
    <nav aria-label="Console" className="-mx-5 flex overflow-x-auto px-5 [scrollbar-width:none]">
      {nav.map((n, i) => {
        const count = "count" in n ? (counts[n.count] ?? 0) : 0;
        return (
          <NavLink
            key={n.href}
            href={n.href}
            className="group relative flex h-12 shrink-0 items-center gap-2 px-3.5 font-display text-sm font-medium uppercase tracking-[0.14em] transition-colors after:absolute after:inset-x-3.5 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-accent after:transition-transform aria-[current=page]:after:scale-x-100 first:pl-0 first:after:left-0"
            activeClassName="text-text"
            inactiveClassName="text-muted hover:text-text hover:after:scale-x-50"
          >
            <span className="font-mono text-[10px] tracking-normal text-muted/70 group-aria-[current=page]:text-accent" aria-hidden>
              {num(i)}
            </span>
            {n.label}
            {count > 0 ? (
              <span className="rounded-sm bg-accent px-1.5 font-mono text-[11px] leading-4 tracking-normal text-bg" aria-label={`${count} waiting`}>
                {count}
              </span>
            ) : null}
          </NavLink>
        );
      })}
    </nav>
  );
}

/** The banner title: the current tab's name. */
export function ConsoleTitle() {
  const current = useCurrent();
  return <>{current ? ("title" in current ? current.title : current.label) : "Console"}</>;
}

/** The banner eyebrow: the tab's number. */
export function ConsoleEyebrow() {
  const current = useCurrent();
  return <>Console{current ? ` · ${current.n}` : ""}</>;
}

/** A line on what the current tab is for (left out on detail pages, which have their own). */
export function ConsoleLead() {
  const current = useCurrent();
  if (!current || current.sub || !("lead" in current)) return null;
  return <p className="text-lg text-muted">{current.lead}</p>;
}
