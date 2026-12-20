"use client";

import { useActionState, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  bellumHours,
  days,
  preferredRoles,
  referralSources,
  regions,
} from "@/lib/applications";
import { submitApplication, type ApplyState } from "./actions";

const noop = () => () => {};
const detectZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
// The browser's list can omit the visitor's own zone (e.g. "UTC"), so add it.
const zoneOptions = (detected: string) =>
  [...new Set([detected, "UTC", ...Intl.supportedValuesOf("timeZone")])].filter(Boolean).sort();

export function ApplyForm({ discordName }: { discordName: string }) {
  const [state, action, pending] = useActionState<ApplyState, FormData>(submitApplication, {});
  const zone = useSyncExternalStore(noop, detectZone, () => "");
  // Fields edited since the last submission no longer show their old error.
  const [edited, setEdited] = useState<{ attempt?: number; names: string[] }>({ names: [] });
  const editedNames = edited.attempt === state.attempt ? edited.names : [];

  if (state.ok) {
    return (
      <div role="status" className="card border-ok/50 p-6">
        <p className="display text-xl">Application received</p>
        <p className="mt-2 text-muted">
          Leadership will review it and get back to you. You can check its status on this page at any time.
        </p>
      </div>
    );
  }

  const v = state.values ?? {};
  const err = (name: string) => (editedNames.includes(name) ? undefined : state.fieldErrors?.[name]?.[0]);
  const markEdited = (e: React.FormEvent<HTMLFormElement>) => {
    const name = (e.target as HTMLInputElement).name;
    if (name && state.fieldErrors?.[name] && !editedNames.includes(name)) {
      setEdited({ attempt: state.attempt, names: [...editedNames, name] });
    }
  };
  const str = (name: string, fallback = "") => (typeof v[name] === "string" ? (v[name] as string) : fallback);
  const daysChosen = Array.isArray(v.availability_days) ? v.availability_days : [];

  return (
    <form key={state.attempt ?? 0} action={action} onChange={markEdited} noValidate className="space-y-10">
      {state.error ? (
        <p role="alert" className="rounded-sm border border-accent/50 bg-accent/10 px-4 py-3 text-sm">
          {state.error}
        </p>
      ) : null}

      <Fieldset legend="Operator">
        <p className="text-sm text-muted">
          Applying as <span className="text-text">{discordName}</span> on Discord.
        </p>
        <Field label="In-game name" name="ign" error={err("ign")}>
          <input id="ign" name="ign" defaultValue={str("ign")} maxLength={32} autoComplete="nickname" className={input} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Region" name="region" error={err("region")}>
            <select id="region" name="region" defaultValue={str("region")} className={input}>
              <option value="" disabled>Choose…</option>
              {regions.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Time zone" name="timezone" error={err("timezone")}>
            <select id="timezone" name="timezone" key={zone} defaultValue={str("timezone", zone)} className={input}>
              <option value="" disabled>Choose…</option>
              {(zone ? zoneOptions(zone) : []).map((z) => (
                <option key={z} value={z}>{z.replaceAll("_", " ")}</option>
              ))}
            </select>
          </Field>
        </div>
      </Fieldset>

      <Fieldset legend="Experience">
        <Field label="Hours played in Bellum" name="bellum_hours" error={err("bellum_hours")}>
          <Choice name="bellum_hours" type="radio" options={bellumHours} checked={(o) => str("bellum_hours") === o} />
        </Field>
        <Field
          label="Previous mil-sim or unit experience"
          name="experience"
          hint="Optional. Units, games, roles you held."
          error={err("experience")}
        >
          <textarea id="experience" name="experience" rows={3} defaultValue={str("experience")} maxLength={1500} className={input} />
        </Field>
        <Field label="Preferred role" name="preferred_role" error={err("preferred_role")}>
          <select id="preferred_role" name="preferred_role" defaultValue={str("preferred_role")} className={input}>
            <option value="" disabled>Choose…</option>
            {preferredRoles.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </Field>
      </Fieldset>

      <Fieldset legend="Availability">
        <Field label="Days you can usually play" name="availability_days" error={err("availability_days")}>
          <Choice
            name="availability_days"
            type="checkbox"
            options={days.map((d) => ({ value: d, label: d }))}
            checked={(o) => daysChosen.includes(o)}
          />
        </Field>
        <Field
          label="Usual times"
          name="availability_times"
          hint="In your own time zone, e.g. “weeknights 19:00–23:00, Saturday afternoons”."
          error={err("availability_times")}
        >
          <input id="availability_times" name="availability_times" defaultValue={str("availability_times")} maxLength={200} className={input} />
        </Field>
      </Fieldset>

      <Fieldset legend="About you">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="How did you find us?" name="referral" error={err("referral")}>
            <select id="referral" name="referral" defaultValue={str("referral")} className={input}>
              <option value="" disabled>Choose…</option>
              {referralSources.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Details" name="referral_detail" hint="Optional, e.g. who referred you." error={err("referral_detail")}>
            <input id="referral_detail" name="referral_detail" defaultValue={str("referral_detail")} maxLength={200} className={input} />
          </Field>
        </div>
        <Field label="Why Ravenfall?" name="why" error={err("why")}>
          <textarea id="why" name="why" rows={5} defaultValue={str("why")} maxLength={2000} className={input} />
        </Field>
      </Fieldset>

      <Fieldset legend="Confirm">
        <Check name="is_adult" label="I am 18 years of age or older." checked={str("is_adult") === "on"} error={err("is_adult")} />
        <Check name="has_mic" label="I have a working microphone and use push-to-talk." checked={str("has_mic") === "on"} error={err("has_mic")} />
        <Check
          name="agrees"
          label="I will follow the chain of command and treat other players with respect."
          checked={str("agrees") === "on"}
          error={err("agrees")}
        />
      </Fieldset>

      <button type="submit" disabled={pending} className="btn-primary w-full py-3 text-base disabled:opacity-60">
        {pending ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}

const input =
  "w-full rounded-sm border border-border bg-bg px-3 py-2.5 text-text placeholder:text-muted/60 " +
  "focus:border-accent focus:outline-none aria-[invalid=true]:border-accent";

function Fieldset({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-5">
      <legend className="display mb-4 w-full border-b border-border pb-2 text-lg">{legend}</legend>
      {children}
    </fieldset>
  );
}

function Field({
  label,
  name,
  hint,
  error,
  children,
}: {
  label: string;
  name: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5" data-invalid={error ? true : undefined}>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      <div className={error ? "[&_input]:border-accent [&_select]:border-accent [&_textarea]:border-accent" : ""}>
        {children}
      </div>
      {error ? (
        <p id={`${name}-error`} className="text-sm text-accent-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Choice({
  name,
  type,
  options,
  checked,
}: {
  name: string;
  type: "radio" | "checkbox";
  options: readonly { value: string; label: string }[];
  checked: (value: string) => boolean;
}) {
  return (
    <div id={name} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label
          key={o.value}
          className="cursor-pointer rounded-sm border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-muted has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:checked]:text-text has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
        >
          <input type={type} name={name} value={o.value} defaultChecked={checked(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function Check({ name, label, checked, error }: { name: string; label: string; checked: boolean; error?: string }) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 h-4 w-4 accent-[#c8102e]" />
        <span className="text-sm">{label}</span>
      </label>
      {error ? <p className="mt-1 pl-7 text-sm text-accent-hover">{error}</p> : null}
    </div>
  );
}
