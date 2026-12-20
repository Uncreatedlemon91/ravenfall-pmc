"use client";

import { useState, useSyncExternalStore } from "react";
import { inputClass } from "./action-form";

const noop = () => () => {};

function toLocalInput(iso: string | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * A date-and-time picker in the viewer's own time zone. It submits the moment
 * as a UTC ISO string in a hidden field, so the server never has to guess the
 * zone. Renders after hydration because the zone is only known in the browser.
 */
export function DateTimeInput({ id, name, defaultIso }: { id: string; name: string; defaultIso?: string }) {
  const initial = useSyncExternalStore(noop, () => toLocalInput(defaultIso), () => null);
  const zone = useSyncExternalStore(noop, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "");
  const [value, setValue] = useState<string | null>(null);
  const local = value ?? initial ?? "";
  const iso = local && !Number.isNaN(new Date(local).getTime()) ? new Date(local).toISOString() : "";
  return (
    <div>
      <input
        id={id}
        type="datetime-local"
        value={local}
        disabled={initial === null}
        onChange={(e) => setValue(e.target.value)}
        className={inputClass}
      />
      <input type="hidden" name={name} value={iso} />
      <p className="mt-1 text-xs text-muted">{zone ? `Your time (${zone}). Members see it in theirs.` : "\u00a0"}</p>
    </div>
  );
}
