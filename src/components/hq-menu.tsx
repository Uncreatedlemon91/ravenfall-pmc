"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { hqMenu, hqPaths } from "@/content/nav";
import { wallpaperThumb, type Wallpaper } from "@/lib/wallpapers";

/**
 * Members' "HQ" button in the header: opens a panel under the header with
 * the field pages (Ops, ORBAT, Squads), the staff shops and the unit pages.
 * Closes on Escape, a click outside, or choosing a page.
 */
export function HqMenu({ wallpaper }: { wallpaper: Wallpaper | null }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const current = hqPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Close when the page changes (a link inside was followed).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={root}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={`relative flex items-center gap-1.5 py-1 font-display text-sm font-medium uppercase tracking-[0.18em] transition-colors hover:text-text ${
          current || open ? "text-text" : "text-muted"
        } ${current ? "after:absolute after:inset-x-0 after:-bottom-[21px] after:h-0.5 after:bg-accent" : ""}`}
      >
        HQ
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open ? (
        <div
          id={panelId}
          className="absolute inset-x-0 top-full animate-fade-up border-b border-border bg-bg shadow-2xl shadow-black/50"
        >
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 lg:grid-cols-[15rem_1fr]">
            <Link
              href="/hq"
              onClick={() => setOpen(false)}
              className="group relative isolate hidden min-h-48 flex-col justify-end overflow-hidden rounded-sm border border-border p-5 lg:flex"
            >
              {wallpaper ? (
                // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP thumbnail
                <img src={wallpaperThumb(wallpaper)} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-70 transition duration-500 group-hover:scale-105" />
              ) : null}
              <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/70 to-bg/10" />
              <span className="eyebrow">Staff shops</span>
              <span className="display mt-1 text-3xl">HQ</span>
              <span className="mt-1 text-sm text-muted group-hover:text-text">Your requests and queues →</span>
            </Link>
            <div className="grid gap-8 sm:grid-cols-3">
              {hqMenu.map((group, g) => (
                <div key={group.title}>
                  <p className="label-mono text-muted">
                    <span className="text-accent">0{g + 1}</span> {group.title}
                  </p>
                  <ul className="mt-3 space-y-1">
                    {group.items.map((item) => {
                      const here = !item.href.includes("#") && (pathname === item.href || pathname.startsWith(`${item.href}/`));
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={here ? "page" : undefined}
                            className="group -mx-3 block rounded-sm px-3 py-2 transition-colors hover:bg-surface-2"
                          >
                            <span className={`flex items-baseline gap-2 font-display text-base font-semibold uppercase tracking-[0.1em] ${here ? "text-accent" : "text-text"}`}>
                              {item.code ? <span className="font-mono text-sm text-accent">{item.code}</span> : null}
                              {item.label}
                            </span>
                            <span className="block text-sm text-muted group-hover:text-text/80">{item.blurb}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
