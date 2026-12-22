"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { commsName, hqMenu, mainNav } from "@/content/nav";
import { NavLink } from "./nav-link";

type Account = { signedIn: boolean; isMember: boolean; isLeader: boolean; /** Unread messages on The Net. */ net?: number };

const item = "block border-b border-border/60 py-4 font-display text-2xl font-semibold uppercase tracking-[0.12em]";

/** Phone and tablet menu: a button in the header that opens a full-width panel. */
export function MobileNav({ account = { signedIn: false, isMember: false, isLeader: false } }: { account?: Account }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const close = () => setOpen(false);
  const net = account.net ?? 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const accountLinks = account.signedIn
    ? [
        { href: "/me", label: "Dashboard" },
        ...(account.isMember ? [{ href: "/hq", label: "HQ overview" }] : []),
        ...(account.isLeader ? [{ href: "/admin", label: "Console" }] : []),
      ]
    : [{ href: "/login", label: "Sign in" }];

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Close menu" : net ? `Open menu, ${net} unread on ${commsName}` : "Open menu"}
        className="relative flex h-10 w-10 items-center justify-center rounded-sm border border-border/80 text-text transition-colors hover:border-accent/60 aria-expanded:border-accent"
      >
        <svg width="18" height="18" viewBox="0 0 22 22" aria-hidden>
          {open ? (
            <path d="M5 5l12 12M17 5L5 17" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
          ) : (
            <path d="M5 3v16M11 3v16M17 3v10" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
          )}
        </svg>
        {net && !open ? <span aria-hidden className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent" /> : null}
      </button>
      {/* Portalled to <body>: the header's backdrop blur would otherwise clip a fixed panel to the header. */}
      {open
        ? createPortal(
        <div
          id={panelId}
          className="fixed inset-x-0 bottom-0 top-16 z-50 animate-fade-up overflow-y-auto bg-bg px-5 pb-10 pt-6 md:hidden"
        >
          {account.isMember ? (
            // The Net first: it's where members spend most of their time.
            <NavLink
              href="/comms"
              onClick={close}
              className="mb-8 flex items-center justify-between rounded-sm border border-accent/50 bg-accent/5 px-4 py-4 font-display text-2xl font-semibold uppercase tracking-[0.12em]"
              activeClassName="text-accent"
              inactiveClassName="text-text"
            >
              {commsName}
              {net ? (
                <span className="rounded-sm bg-accent px-2 py-0.5 font-mono text-xs font-semibold tracking-normal text-bg">
                  {net > 99 ? "99+" : net}
                  <span className="sr-only"> unread</span>
                </span>
              ) : (
                <span aria-hidden className="text-accent">→</span>
              )}
            </NavLink>
          ) : null}
          {account.isMember ? (
            <nav aria-label="HQ">
              {hqMenu.map((group, g) => (
                <div key={group.title} className={g ? "mt-8" : ""}>
                  <p className="eyebrow">{group.title}</p>
                  {group.items.map((l) => (
                    <NavLink key={l.href} href={l.href} onClick={close} className={`${item} text-xl`} activeClassName="text-accent" inactiveClassName="text-text">
                      {l.code ? <span className="mr-2 font-mono text-base text-accent">{l.code}</span> : null}
                      {l.label}
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>
          ) : (
            <nav aria-label="Main">
              {mainNav.map((l) => (
                <NavLink key={l.href} href={l.href} onClick={close} className={item} activeClassName="text-accent" inactiveClassName="text-text">
                  {l.label}
                </NavLink>
              ))}
            </nav>
          )}
          {!account.isMember ? (
            <div className="mt-8 rounded-sm border border-accent/40 bg-surface/50 p-5">
              <p className="display text-xl">Ready to deploy?</p>
              <p className="mt-1 text-sm text-muted">Applications take about five minutes.</p>
              <NavLink href="/apply" onClick={close} className="btn-primary mt-4 w-full justify-center py-3" activeClassName="" inactiveClassName="">
                Apply to join
              </NavLink>
            </div>
          ) : null}
          <p className="eyebrow mt-10">Account</p>
          <nav aria-label="Account" className="mt-2">
            {accountLinks.map((l) => (
              <NavLink key={l.href} href={l.href} onClick={close} className={`${item} text-xl`} activeClassName="text-accent" inactiveClassName="text-muted">
                {l.label}
              </NavLink>
            ))}
          </nav>
        </div>,
            document.body,
          )
        : null}
    </div>
  );
}
