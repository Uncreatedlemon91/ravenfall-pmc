"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { saveAvailability } from "@/app/me/actions";
import type { ActionState } from "@/lib/action-state";
import { toast } from "./toaster";

// Availability is stored as UTC hours of the week (0 = Monday 00:00 UTC).
// These grids show it in the viewer's own time zone, so they render after
// hydration, when the zone is known.

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const noop = () => () => {};

/** utc[d][h]: the UTC hour-of-week shown at local day d (0 = Monday), hour h. */
function localToUtc(): number[][] {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return DAYS.map((_, d) =>
    Array.from({ length: 24 }, (_, h) => {
      const t = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + d, h);
      return ((t.getUTCDay() + 6) % 7) * 24 + t.getUTCHours();
    }),
  );
}

function useLocalGrid() {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const zone = useSyncExternalStore(noop, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "");
  const grid = useMemo(() => (ready ? localToUtc() : null), [ready]);
  return { grid, zone };
}

function HourLabels() {
  return (
    <div className="grid grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-px font-mono text-[9px] text-muted" aria-hidden>
      <span />
      {Array.from({ length: 24 }, (_, h) => (
        <span key={h} className="text-center">{h % 3 === 0 ? String(h).padStart(2, "0") : ""}</span>
      ))}
    </div>
  );
}

/** Click or drag across hours to mark when you can usually play. */
export function AvailabilityEditor({ initial }: { initial: number[] }) {
  const { grid, zone } = useLocalGrid();
  const [hours, setHours] = useState(() => new Set(initial));
  const [saving, setSaving] = useState(false);
  const painting = useRef<boolean | null>(null);

  const paint = (utc: number, on: boolean) =>
    setHours((prev) => {
      if (prev.has(utc) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(utc);
      else next.delete(utc);
      return next;
    });

  async function save() {
    setSaving(true);
    const fd = new FormData();
    fd.set("hours", JSON.stringify([...hours].sort((a, b) => a - b)));
    const result: ActionState = await saveAvailability({}, fd);
    setSaving(false);
    if (result.done) toast(result.done);
    else if (result.error) toast(result.error, "error");
  }

  if (!grid) return <div className="h-56 animate-pulse rounded-sm bg-surface-2" />;
  return (
    <div onPointerUp={() => (painting.current = null)} onPointerLeave={() => (painting.current = null)}>
      <div className="overflow-x-auto">
        <div className="min-w-[34rem] space-y-px select-none">
          <HourLabels />
          {DAYS.map((day, d) => (
            <div key={day} className="grid grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-px">
              <span className="font-mono text-[11px] leading-6 text-muted">{day}</span>
              {grid[d].map((utc, h) => {
                const on = hours.has(utc);
                return (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${day} ${String(h).padStart(2, "0")}:00`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      painting.current = !on;
                      paint(utc, !on);
                    }}
                    onPointerEnter={() => {
                      if (painting.current !== null) paint(utc, painting.current);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter") {
                        e.preventDefault();
                        paint(utc, !on);
                      }
                    }}
                    className={`h-6 rounded-[2px] transition-colors ${on ? "bg-accent" : "bg-surface-2 hover:bg-border"}`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {zone ? `Your time (${zone}). ` : ""}
          {hours.size} hours a week. Leaders use this to pick op times.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setHours(new Set())} className="btn-ghost px-3 py-1.5 text-sm">Clear</button>
          <button type="button" onClick={save} disabled={saving} className="btn-primary px-4 py-1.5 text-sm disabled:opacity-60">
            {saving ? "Saving…" : "Save availability"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** How many members are free in each hour, in the viewer's local time. */
export function AvailabilityHeatmap({ counts, total }: { counts: number[]; total: number }) {
  const { grid, zone } = useLocalGrid();
  const max = Math.max(1, ...counts);
  if (!grid) return <div className="h-56 animate-pulse rounded-sm bg-surface-2" />;
  return (
    <div>
      <div className="overflow-x-auto">
        <div className="min-w-[34rem] space-y-px">
          <HourLabels />
          {DAYS.map((day, d) => (
            <div key={day} className="grid grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-px">
              <span className="font-mono text-[11px] leading-6 text-muted">{day}</span>
              {grid[d].map((utc, h) => {
                const n = counts[utc] ?? 0;
                return (
                  <span
                    key={h}
                    title={`${day} ${String(h).padStart(2, "0")}:00 · ${n} free`}
                    className="h-6 rounded-[2px] bg-accent"
                    style={{ opacity: n === 0 ? 0.06 : 0.15 + 0.85 * (n / max) }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        {zone ? `Your time (${zone}). ` : ""}
        Darker = more members free. {total === 1 ? "1 member has" : `${total} members have`} set availability; busiest hour: {Math.max(0, ...counts)} free.
      </p>
    </div>
  );
}
