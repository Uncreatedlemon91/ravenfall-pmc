"use client";

import { useEffect, useState } from "react";

export type SectionLink = { id: string; n: string; title: string; leaders?: boolean };

/**
 * A numbered index of a long page's sections that follows the reader:
 * a sticky column on wide screens, a sliding strip under the header on
 * phones. The section in view is marked as current.
 */
export function SectionNav({ items, label = "Sections" }: { items: SectionLink[]; label?: string }) {
  const [active, setActive] = useState(items[0]?.id);
  const ids = items.map((i) => i.id).join(" ");

  useEffect(() => {
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = ids.split(" ").find((id) => seen.get(id));
        if (first) setActive(first);
      },
      // A band across the upper part of the screen: the section crossing it is "current".
      { rootMargin: "-25% 0px -65% 0px" },
    );
    for (const id of ids.split(" ")) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [ids]);

  // Keep the current item in view in the phone strip. Scroll only the strip,
  // sideways: scrollIntoView would also move the page, fighting the reader's
  // own scroll and pulling them back up.
  useEffect(() => {
    const link = document.querySelector<HTMLElement>(`[data-section-link="${active}"]`);
    const strip = link?.closest("ol");
    if (!link || !strip || strip.scrollWidth <= strip.clientWidth) return;
    const left = link.offsetLeft - strip.offsetLeft;
    const right = left + link.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollTo({ left: left - 16 });
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: right - strip.clientWidth + 16 });
  }, [active]);

  return (
    <nav
      aria-label={label}
      className="sticky top-16 z-20 -mx-5 border-b border-border bg-bg/90 px-5 backdrop-blur lg:top-24 lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none"
    >
      <p className="label-mono hidden pb-3 text-muted lg:block">{label}</p>
      <ol className="flex gap-1 overflow-x-auto [scrollbar-width:none] lg:flex-col lg:gap-0 lg:overflow-visible lg:border-l lg:border-border">
        {items.map((item, i) => {
          const current = item.id === active;
          const firstLeader = item.leaders && !items[i - 1]?.leaders;
          return (
            <li key={item.id} className={firstLeader ? "lg:mt-4 lg:border-t lg:border-border lg:pt-4" : ""}>
              {firstLeader ? <p className="label-mono hidden px-4 pb-1 text-warn lg:block">Leadership</p> : null}
              <a
                href={`#${item.id}`}
                data-section-link={item.id}
                aria-current={current ? "location" : undefined}
                className={`-mb-px flex items-baseline gap-2 whitespace-nowrap border-b-2 px-3 py-3 font-display text-sm uppercase tracking-[0.14em] transition-colors lg:-mb-0 lg:-ml-px lg:border-b-0 lg:border-l-2 lg:px-4 lg:py-1.5 ${
                  current ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
                }`}
              >
                <span className={`font-mono text-[10px] tracking-normal ${current ? "text-accent" : "text-muted/70"}`} aria-hidden>
                  {item.n}
                </span>
                {item.title}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
