"use client";

import { useActionState } from "react";
import { recordAttendance } from "@/app/ops/actions";
import type { AttendanceState } from "@/lib/records";

const options: { state: AttendanceState; label: string; on: string }[] = [
  { state: "present", label: "Present", on: "border-ok bg-ok/15 text-ok" },
  { state: "late", label: "Late", on: "border-warn bg-warn/15 text-warn" },
  { state: "absent", label: "Absent", on: "border-accent bg-accent/15 text-accent-hover" },
  { state: "excused", label: "Excused", on: "border-muted bg-surface-2 text-text" },
];

/** One-click attendance marks for one member. Clicking the current mark clears it. */
export function AttendanceButtons({
  opId,
  memberId,
  current,
  name,
}: {
  opId: number;
  memberId: string;
  current: AttendanceState | null;
  name: string;
}) {
  const [state, action, pending] = useActionState(recordAttendance, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="op_id" value={opId} />
      <input type="hidden" name="member_id" value={memberId} />
      {options.map((o) => {
        const on = current === o.state;
        return (
          <button
            key={o.state}
            type="submit"
            name="state"
            value={on ? "" : o.state}
            disabled={pending}
            aria-pressed={on}
            aria-label={`${o.label}: ${name}`}
            className={`rounded-sm border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider transition disabled:opacity-60 ${
              on ? o.on : "border-border text-muted hover:border-muted hover:text-text"
            }`}
          >
            {o.label}
          </button>
        );
      })}
      {state.error ? <span role="alert" className="text-xs text-accent-hover">{state.error}</span> : null}
    </form>
  );
}
