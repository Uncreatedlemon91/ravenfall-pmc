"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 15_000);
  return () => clearInterval(timer);
}

/** "T-2d 14h", "T-3h 05m", "T-12m", or "Underway" once started. */
export function countdownLabel(iso: string, now: number, durationMin = 0) {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return now < new Date(iso).getTime() + durationMin * 60_000 ? "Underway" : "Ended";
  const mins = Math.floor(ms / 60_000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `T-${d}d ${String(h).padStart(2, "0")}h`;
  if (h > 0) return `T-${h}h ${String(m).padStart(2, "0")}m`;
  return `T-${m}m`;
}

/**
 * A live countdown to `iso`, refreshed every 15 seconds. Renders `fallback`
 * on the server, where the visitor's clock is unknown.
 */
export function Countdown({ iso, durationMin, fallback = "—", className }: { iso: string; durationMin?: number; fallback?: string; className?: string }) {
  const label = useSyncExternalStore(
    subscribe,
    () => countdownLabel(iso, Date.now(), durationMin),
    () => null,
  );
  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {label ?? fallback}
    </time>
  );
}
