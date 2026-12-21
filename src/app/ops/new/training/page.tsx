import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { createTraining } from "@/app/ops/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { DateTimeInput } from "@/components/datetime-input";
import { AvailabilityPanel } from "@/components/ops/availability-panel";
import { Field } from "@/components/ops/op-fields";
import { getCatalogue } from "@/lib/records";

export const metadata: Metadata = { title: "New training" };

export default function NewTrainingPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/ops" className="label-mono text-muted hover:text-text">
        ← All operations
      </Link>
      <p className="eyebrow mt-6">Training</p>
      <h1 className="display mt-3 text-4xl">New training session</h1>
      <p className="mt-3 text-muted">
        A draft with one Instructor slot and a slot per trainee. When you complete attendance, everyone marked present
        is proposed for the qualification. Training does not count towards attendance rates.
      </p>
      <div className="mt-8 space-y-6">
        <Suspense fallback={<div className="card h-80 animate-pulse" />}>
          <RequireTier min="leader" next="/ops/new/training">
            {() => <TrainingForm />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function TrainingForm() {
  const { quals } = await getCatalogue();
  return (
    <>
      <div className="card p-6">
        <ActionForm action={createTraining} submitLabel="Create draft" buttonClassName="btn-primary px-5 py-2.5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Session name" htmlFor="name" className="sm:col-span-2">
              <input id="name" name="name" required maxLength={80} placeholder="CLS course" className={inputClass} />
            </Field>
            <Field label="Qualification awarded" htmlFor="qualification_id" className="sm:col-span-2">
              <select id="qualification_id" name="qualification_id" defaultValue="" className={inputClass}>
                <option value="">None (practice session)</option>
                {quals.map((q) => (
                  <option key={q.id} value={q.id}>{q.code} · {q.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Start" htmlFor="starts_at_local">
              <DateTimeInput id="starts_at_local" name="starts_at" />
            </Field>
            <Field label="Duration (minutes)" htmlFor="duration_min">
              <input id="duration_min" name="duration_min" type="number" min={15} max={720} step={15} defaultValue={90} className={inputClass} />
            </Field>
            <Field label="Trainee seats" htmlFor="capacity">
              <input id="capacity" name="capacity" type="number" min={1} max={40} defaultValue={6} className={inputClass} />
            </Field>
            <Field label="Sign-up closes (minutes before start)" htmlFor="cutoff_min">
              <input id="cutoff_min" name="cutoff_min" type="number" min={0} max={2880} step={15} defaultValue={60} className={inputClass} />
            </Field>
          </div>
        </ActionForm>
      </div>
      <AvailabilityPanel />
    </>
  );
}
