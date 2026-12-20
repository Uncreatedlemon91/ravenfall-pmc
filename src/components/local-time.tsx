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
