"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

const DESKTOP = "(min-width: 1024px)";
const WHEEL_LOCK_MS = 700;
const WHEEL_QUIET_MS = 220;

/**
 * The landing page as a row of full-screen panels on desktop: move between
 * them with the mouse wheel, a trackpad swipe, the arrow or Page Up/Down keys,
 * or the bar along the bottom. A panel that is taller than the screen scrolls
 * down first. On phones (and before this script runs) the panels are ordinary
 * stacked sections, so nothing is ever out of reach.
 */
export function Shutters({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [desktop, setDesktop] = useState(false);
  const lock = useRef(0);

  const panels = useCallback(() => [...(ref.current?.querySelectorAll<HTMLElement>(":scope > [data-panel]") ?? [])], []);

  const go = useCallback(
    (index: number) => {
      const el = ref.current;
      const list = panels();
      if (!el || list.length === 0) return;
      const i = Math.max(0, Math.min(list.length - 1, index));
      const current = Math.round(el.scrollLeft / el.clientWidth);
      // Arrive at the top of a panel going forward, at its end coming back.
      const scroller = list[i].querySelector<HTMLElement>(".panel-scroll");
      if (scroller && i !== current) scroller.scrollTop = i > current ? 0 : scroller.scrollHeight;
      el.scrollTo({ left: i * el.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
    [panels],
  );

  // Desktop or not, panel labels, the active panel and where the row starts.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mq = matchMedia(DESKTOP);
    const sync = () => {
      setDesktop(mq.matches);
      el.style.setProperty("--shutters-top", `${el.getBoundingClientRect().top + window.scrollY}px`);
    };
    sync();
    setLabels(panels().map((p) => p.dataset.label ?? ""));
    el.dataset.ready = "";

    const mark = () => {
      const i = el.clientWidth ? Math.round(el.scrollLeft / el.clientWidth) : 0;
      panels().forEach((p, n) => p.toggleAttribute("data-active", n === i || !mq.matches));
      setActive(i);
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    mq.addEventListener("change", sync);
    mq.addEventListener("change", mark);
    window.addEventListener("resize", sync);
    return () => {
      el.removeEventListener("scroll", mark);
      mq.removeEventListener("change", sync);
      mq.removeEventListener("change", mark);
      window.removeEventListener("resize", sync);
    };
  }, [panels]);

  // Vertical wheel moves sideways, once the current panel has scrolled to its end.
  useEffect(() => {
    const el = ref.current;
    if (!el || !desktop) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // pinch zoom, or a sideways swipe the browser handles
      const now = Date.now();
      if (now < lock.current) {
        // Still moving, or the tail of the gesture that started the move.
        e.preventDefault();
        lock.current = Math.max(lock.current, now + WHEEL_QUIET_MS);
        return;
      }
      if (window.scrollY > 1) return; // the page itself is scrolled towards the footer: let it scroll back
      if (e.deltaY > 0 && active >= labels.length - 1) return; // past the last panel: on down to the footer
      const scroller = panels()[active]?.querySelector<HTMLElement>(".panel-scroll");
      if (scroller) {
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
        const atTop = scroller.scrollTop <= 2;
        if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) return;
      }
      e.preventDefault();
      // One gesture, one panel: a wheel spin or trackpad fling sends a stream
      // of events, which the lock above swallows until the stream pauses.
      lock.current = now + WHEEL_LOCK_MS;
      go(active + (e.deltaY > 0 ? 1 : -1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [desktop, active, go, panels, labels.length]);

  // Keyboard: arrows, Page Up/Down, Space, Home and End (not while typing).
  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || t?.closest("input, textarea, select, [contenteditable], iframe, summary")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || (e.key === " " && !t?.closest("button, a"))) {
        // Up and down behave like the mouse wheel: scroll a long panel first,
        // then move to the next panel; past the last one, on to the footer.
        const down = e.key === "ArrowDown" || (e.key === " " && !e.shiftKey);
        if (window.scrollY > 1) return; // the page is scrolled towards the footer: let it scroll
        const scroller = panels()[active]?.querySelector<HTMLElement>(".panel-scroll");
        if (scroller) {
          const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
          const atTop = scroller.scrollTop <= 2;
          if ((down && !atBottom) || (!down && !atTop)) {
            e.preventDefault();
            scroller.scrollBy({ top: (down ? 1 : -1) * scroller.clientHeight * 0.4, behavior: "smooth" });
            return;
          }
        }
        if (down && active >= labels.length - 1) return; // past the last panel: on down to the footer
        e.preventDefault();
        if (Date.now() < lock.current) return; // still moving: a held key moves one panel at a time
        lock.current = Date.now() + WHEEL_LOCK_MS;
        go(active + (down ? 1 : -1));
        return;
      }
      const next = { ArrowRight: active + 1, PageDown: active + 1, ArrowLeft: active - 1, PageUp: active - 1, Home: 0, End: Infinity }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      go(next === Infinity ? labels.length - 1 : next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktop, active, go, panels, labels.length]);

  return (
    <div className="relative">
      <div ref={ref} className="shutters">
        {children}
      </div>
      {desktop && labels.length > 1 ? (
        <nav aria-label="Landing page sections" className="shutters-nav">
          <button type="button" onClick={() => go(active - 1)} disabled={active === 0} aria-label="Previous section" className="shutters-arrow">
            ←
          </button>
          <ol className="flex items-center gap-1">
            {labels.map((label, i) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={i === active ? "step" : undefined}
                  className={`group flex items-center gap-2 px-2.5 py-1.5 font-display text-xs uppercase tracking-[0.18em] transition-colors ${i === active ? "text-text" : "text-muted hover:text-text"}`}
                >
                  <span className={`font-mono text-[10px] ${i === active ? "text-accent" : ""}`}>{String(i + 1).padStart(2, "0")}</span>
                  <span className={i === active ? "" : "hidden xl:inline"}>{label}</span>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => go(active + 1)} disabled={active === labels.length - 1} aria-label="Next section" className="shutters-arrow">
            →
          </button>
          <span aria-hidden className="absolute inset-x-0 -bottom-px h-px bg-border">
            <span className="block h-px bg-accent transition-[width] duration-500" style={{ width: `${((active + 1) / labels.length) * 100}%` }} />
          </span>
        </nav>
      ) : null}
    </div>
  );
}
