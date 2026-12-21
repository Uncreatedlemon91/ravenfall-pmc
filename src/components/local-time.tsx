"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Shows a UTC timestamp in the viewer's own time zone. The server renders a
 * UTC fallback; the browser swaps in local time after hydration.
 */
export function LocalTime({ iso, withZone = true, dateOnly = false }: { iso: string; withZone?: boolean; dateOnly?: boolean }) {
  const local = useSyncExternalStore(
    noop,
    () => format(iso, undefined, withZone, dateOnly),
    () => null,
  );
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {local ?? format(iso, "UTC", withZone, dateOnly)}
    </time>
  );
}

function format(iso: string, timeZone: string | undefined, withZone: boolean, dateOnly: boolean) {
  const options: Intl.DateTimeFormatOptions = dateOnly
    ? { day: "numeric", month: "short", year: "numeric", timeZone }
    : {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
        timeZoneName: withZone ? "short" : undefined,
      };
  return new Intl.DateTimeFormat(undefined, options).format(new Date(iso));
}

/** A calendar-leaf date (weekday, day, month) in the viewer's time zone. */
export function LocalDateTile({ iso, className = "" }: { iso: string; className?: string }) {
  const local = useSyncExternalStore(noop, () => parts(iso, undefined), () => null);
  const { weekday, day, month } = local ?? parts(iso, "UTC");
  return (
    <time dateTime={iso} suppressHydrationWarning className={`flex flex-col items-center leading-none ${className}`}>
      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">{weekday}</span>
      <span className="mt-1 font-display text-3xl font-bold">{day}</span>
      <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-accent">{month}</span>
    </time>
  );
}

const leaf = new Map<string, { weekday: string; day: string; month: string }>();

function parts(iso: string, timeZone: string | undefined) {
  // Cached so useSyncExternalStore sees the same object on every render.
  const key = `${iso}|${timeZone ?? ""}`;
  let hit = leaf.get(key);
  if (!hit) {
    const d = new Date(iso);
    const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...o, timeZone }).format(d);
    hit = { weekday: f({ weekday: "short" }), day: f({ day: "numeric" }), month: f({ month: "short" }) };
    leaf.set(key, hit);
  }
  return hit;
}
