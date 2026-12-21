"use client";

import { useEffect, useRef, type ReactNode } from "react";

const KEY = "rf-unread-seen";

/** Rings its icon once when the unread count is higher than last time this browser saw it. */
export function BellRing({ unread, children }: { unread: number; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(KEY)) || 0;
      localStorage.setItem(KEY, String(unread));
    } catch {
      return;
    }
    const el = ref.current;
    if (!el || unread <= seen) return;
    el.classList.remove("bell-ring");
    void el.offsetWidth; // restart the animation if it ran before
    el.classList.add("bell-ring");
  }, [unread]);
  return (
    <span ref={ref} className="inline-flex">
      {children}
    </span>
  );
}
