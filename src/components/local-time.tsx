"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Shows a UTC timestamp in the viewer's own time zone. The server renders a
 * UTC fallback; the browser swaps in local time after hydration.
 */
export function LocalTime({ iso, withZone = true }: { iso: string; withZone?: boolean }) {
  const local = useSyncExternalStore(
    noop,
    () => format(iso, undefined, withZone),
    () => null,
  );
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {local ?? format(iso, "UTC", withZone)}
    </time>
  );
}

function format(iso: string, timeZone: string | undefined, withZone: boolean) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: withZone ? "short" : undefined,
  }).format(new Date(iso));
}
