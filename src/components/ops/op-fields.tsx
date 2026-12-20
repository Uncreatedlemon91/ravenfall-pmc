import { inputClass } from "@/components/action-form";
import { DateTimeInput } from "@/components/datetime-input";
import type { Op } from "@/lib/ops";

/** Name, time, duration, map, mode and sign-up cut-off for an op form. */
export function OpFields({ op }: { op?: Op }) {
  const cutoff = op?.signup_cutoff
    ? Math.round((new Date(op.starts_at).getTime() - new Date(op.signup_cutoff).getTime()) / 60_000)
    : 60;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Operation name" htmlFor="name" className="sm:col-span-2">
        <input id="name" name="name" required maxLength={80} defaultValue={op?.name} placeholder="Op Iron Raven" className={inputClass} />
      </Field>
      <Field label="Start" htmlFor="starts_at_local">
        <DateTimeInput id="starts_at_local" name="starts_at" defaultIso={op?.starts_at} />
      </Field>
      <Field label="Duration (minutes)" htmlFor="duration_min">
        <input id="duration_min" name="duration_min" type="number" min={15} max={720} step={15} defaultValue={op?.duration_min ?? 120} className={inputClass} />
      </Field>
      <Field label="Map (optional)" htmlFor="map">
        <input id="map" name="map" maxLength={80} defaultValue={op?.map ?? ""} className={inputClass} />
      </Field>
      <Field label="Game mode (optional)" htmlFor="game_mode">
        <input id="game_mode" name="game_mode" maxLength={80} defaultValue={op?.game_mode ?? ""} className={inputClass} />
      </Field>
      <Field label="Sign-up closes (minutes before start)" htmlFor="cutoff_min">
        <input id="cutoff_min" name="cutoff_min" type="number" min={0} max={2880} step={15} defaultValue={cutoff} className={inputClass} />
      </Field>
    </div>
  );
}

export function Field({ label, htmlFor, className = "", children }: { label: string; htmlFor: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}
