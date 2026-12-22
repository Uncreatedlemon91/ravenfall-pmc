"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";

const SELECTOR = "[data-reveal]:not([data-shown]), [data-fill]:not([data-shown]), [data-type]:not([data-shown])";
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Drives the site's scroll reveals. Marks the page with .motion (so
 * [data-reveal], [data-fill] and [data-type] start hidden), then marks each
 * one data-shown as it scrolls into view, staggering those that arrive
 * together. Whatever is already on screen when it starts is shown at once,
 * so the first paint never flickers. Does nothing with reduced motion.
 */
export function MotionObserver() {
  useEffect(() => {
    if (reduced() || !("IntersectionObserver" in window)) return;
    const root = document.documentElement;
    const inView = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.top < window.innerHeight && r.bottom > 0;
    };
    // Already visible at start: leave them be.
    document.querySelectorAll(SELECTOR).forEach((el) => {
      if (inView(el)) el.setAttribute("data-shown", "");
    });
    root.classList.add("motion");

    const io = new IntersectionObserver(
      (entries) => {
        let i = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.style.setProperty("--i", String(Math.min(i++, 8)));
          el.setAttribute("data-shown", "");
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    const watch = (scope: ParentNode) => scope.querySelectorAll(SELECTOR).forEach((el) => io.observe(el));
    watch(document);
    // New content after client navigation or a refresh.
    const mo = new MutationObserver((records) => {
      for (const r of records)
        r.addedNodes.forEach((n) => {
          if (!(n instanceof Element)) return;
          if (n.matches(SELECTOR)) io.observe(n);
          watch(n);
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      root.classList.remove("motion");
    };
  }, []);
  return null;
}

/**
 * The page-change shutter: when the path changes, seven slats cover the new
 * page in the same commit and retract to open it. Not on the first load
 * (banners open their own slats), not for search or hash changes.
 */
export function PageShutter() {
  const pathname = usePathname();
  const [prev, setPrev] = useState(pathname);
  const [run, setRun] = useState(0);
  if (pathname !== prev) {
    setPrev(pathname);
    // Moving between comms channels is a quick switch, not a page change.
    const inComms = (p: string) => p === "/comms" || p.startsWith("/comms/");
    if (!reduced() && !(inComms(pathname) && inComms(prev))) setRun(run + 1);
  }
  if (!run) return null;
  return (
    <div key={run} aria-hidden className="page-shutter" onAnimationEnd={(e) => e.currentTarget.lastElementChild === e.target && setRun(0)}>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} style={{ "--i": i } as CSSProperties} />
      ))}
    </div>
  );
}

/** A number that counts up from zero once, shortly after it appears. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduced() || value <= 1) return;
    let frame = 0;
    const start = performance.now() + 160;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / 700));
      // Ease out: quick at first, settling on the value.
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className="tabular-nums">{shown}</span>;
}
