import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { addOpSlot, assignOpSlot, deleteOp, deleteOpSlot, duplicateOp, retitleOpSlot, setOpStatus, updateOp } from "@/app/ops/actions";
import { AvailabilityPanel } from "@/components/ops/availability-panel";
import { ActionForm, inputClass } from "@/components/action-form";
import { CoverPicker } from "@/components/ops/cover-picker";
import { Field, OpFields } from "@/components/ops/op-fields";
import { OpStatusBadge } from "@/components/ops/op-status";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { briefingFields, getOp, groupSlots, type Op, type OpSlot, type OpStatus } from "@/lib/ops";
import { listMembers, type MemberSummary } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit operation" };

export default function EditOpPage({ params }: PageProps<"/ops/[id]/edit">) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequireTier min="leader" next="/ops">
          {(viewer) => <Editor params={params} viewer={viewer} />}
        </RequireTier>
      </Suspense>
    </div>
  );
}

async function Editor({ params, viewer }: { params: PageProps<"/ops/[id]/edit">["params"]; viewer: CurrentProfile }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const supabase = (await createClient())!;
  const [detail, members, roles, quals] = await Promise.all([
    getOp(id),
    listMembers(),
    supabase.from("roles").select("id, code, name").order("id"),
    supabase.from("member_quals").select("member_id, qualification:qualifications(code)").eq("status", "approved"),
  ]);
  if (!detail) notFound();
  // Who has logged leave covering the op's day (UTC), to flag in the pickers.
  const day = detail.op.starts_at.slice(0, 10);
  const { data: leaves } = await supabase.from("leaves").select("member_id").lte("starts_on", day).gte("ends_on", day);
  const away = new Set(((leaves ?? []) as { member_id: string }[]).map((l) => l.member_id));
  const { op, slots } = detail;
  const held = new Map<string, Set<string>>();
  for (const q of (quals.data ?? []) as unknown as { member_id: string; qualification: { code: string } }[]) {
    if (!held.has(q.member_id)) held.set(q.member_id, new Set());
    held.get(q.member_id)!.add(q.qualification.code);
  }
  const current = members.filter((m) => m.status !== "discharged");
  const slotOf = new Map(slots.filter((s) => s.member_id).map((s) => [s.member_id!, s]));
  const labels = [...new Set(slots.map((s) => s.unit_label))];

  return (
    <div className="space-y-10">
      <div>
        <Link href={`/ops/${op.id}`} className="label-mono text-muted hover:text-text">
          ← View op
        </Link>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <h1 className="display text-4xl">{op.name}</h1>
          <OpStatusBadge status={op.status} />
        </div>
      </div>

      <StatusBar op={op} isAdmin={hasTier(viewer, "admin")} />

      <CoverPicker op={op} />

      <section className="card p-6" aria-labelledby="details">
        <h2 id="details" className="display text-xl">Details</h2>
        <ActionForm action={updateOp} submitLabel="Save" buttonClassName="btn-primary px-5 py-2.5" className="mt-5 !space-y-6">
          <input type="hidden" name="op_id" value={op.id} />
          <OpFields op={op} />
          <fieldset className="space-y-4">
            <legend className="label-mono text-muted">Briefing (each part optional; empty parts are hidden)</legend>
            {briefingFields.map((f) => (
              <Field key={f.key} label={f.label} htmlFor={f.key}>
                <textarea id={f.key} name={f.key} rows={3} maxLength={2000} defaultValue={op[f.key] ?? ""} placeholder={f.hint} className={inputClass} />
              </Field>
            ))}
          </fieldset>
          <Field label="Other notes (optional)" htmlFor="notes">
            <textarea id="notes" name="notes" rows={3} maxLength={2000} defaultValue={op.notes ?? ""} placeholder="Muster time, server, comms channel" className={inputClass} />
          </Field>
        </ActionForm>
      </section>

      <AvailabilityPanel open={false} />

      <section className="card p-6" aria-labelledby="duplicate">
        <h2 id="duplicate" className="display text-xl">Duplicate</h2>
        <p className="mt-1 text-sm text-muted">
          Copies the details, briefing, cover and slots (not the people) as drafts, a week apart starting a week after this op.
          Check each copy&apos;s time and publish it when ready.
        </p>
        <ActionForm action={duplicateOp} submitLabel="Make copies" buttonClassName="btn-ghost px-4 py-2" className="mt-4 flex flex-wrap items-end gap-3 !space-y-0">
          <input type="hidden" name="op_id" value={op.id} />
          <Field label="How many weeks" htmlFor="weeks">
            <select id="weeks" name="weeks" defaultValue="1" className={`${inputClass} w-40`}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>{w === 1 ? "Next week only" : `${w} weeks`}</option>
              ))}
            </select>
          </Field>
        </ActionForm>
      </section>

      <section aria-labelledby="op-slots">
        <h2 id="op-slots" className="display text-xl">Slots</h2>
        <p className="mt-1 text-sm text-muted">
          Members claim slots themselves once the op is published. You can place anyone; placing someone without the
          slot&apos;s qualifications is allowed but logged as an override.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {groupSlots(slots).map((g) => (
            <div key={g.label} className="card min-w-0 p-4" role="group" aria-label={g.label}>
              <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">{g.label}</h3>
              <ul className="mt-2 divide-y divide-border/60">
                {g.items.map((s) => (
                  <SlotEditor key={s.id} slot={s} members={current} held={held} slotOf={slotOf} away={away} />
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="card mt-4 border-dashed p-4">
          <ActionForm action={addOpSlot} submitLabel="Add slot" className="flex flex-wrap items-end gap-3 !space-y-0">
            <input type="hidden" name="op_id" value={op.id} />
            <Field label="Unit" htmlFor="new_unit_label">
              <input id="new_unit_label" name="unit_label" list="unit-labels" placeholder="e.g. 1-1 / Alpha" className={`${inputClass} w-48`} />
              <datalist id="unit-labels">
                {labels.map((l) => <option key={l} value={l} />)}
              </datalist>
            </Field>
            <Field label="Role" htmlFor="new_role_id">
              <select id="new_role_id" name="role_id" defaultValue="" className={`${inputClass} w-64`}>
                <option value="" disabled>Choose…</option>
                {((roles.data ?? []) as { id: number; code: string; name: string }[]).map((r) => (
                  <option key={r.id} value={r.id}>{r.code} · {r.name}</option>
                ))}
              </select>
            </Field>
          </ActionForm>
        </div>
      </section>
    </div>
  );
}

const transitions: Record<OpStatus, { to: OpStatus; label: string; primary?: boolean; confirm?: string; admin?: boolean }[]> = {
  draft: [
    { to: "published", label: "Publish for sign-up", primary: true },
    { to: "cancelled", label: "Cancel op", confirm: "Cancel this operation?" },
  ],
  published: [
    { to: "completed", label: "Mark completed" },
    { to: "draft", label: "Back to draft", confirm: "Hide this op from members again?" },
    { to: "cancelled", label: "Cancel op", confirm: "Cancel this operation? Members will see it as cancelled." },
  ],
  completed: [{ to: "published", label: "Reopen", admin: true }],
  cancelled: [{ to: "published", label: "Reopen", admin: true }],
};

function StatusBar({ op, isAdmin }: { op: Op; isAdmin: boolean }) {
  const actions = transitions[op.status].filter((t) => !t.admin || isAdmin);
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <p className="mr-auto text-sm text-muted">
        {op.status === "draft"
          ? "Draft: only leaders can see it. Publish when the slots are ready."
          : op.status === "published"
            ? "Published: members can sign up."
            : op.status === "completed"
              ? "Completed."
              : "Cancelled."}
      </p>
      {actions.map((t) => (
        <ActionForm
          key={t.to}
          action={setOpStatus}
          submitLabel={t.label}
          buttonClassName={t.primary ? "btn-primary px-4 py-2" : "btn-ghost px-4 py-2"}
          confirmMessage={t.confirm}
          className="!space-y-0"
        >
          <input type="hidden" name="op_id" value={op.id} />
          <input type="hidden" name="status" value={t.to} />
        </ActionForm>
      ))}
      {isAdmin ? (
        <ActionForm
          action={deleteOp}
          submitLabel="Delete"
          buttonClassName="px-3 py-2 text-sm text-muted hover:text-accent-hover"
          confirmMessage={`Delete ${op.name} and all its sign-ups? This cannot be undone.`}
          className="!space-y-0"
        >
          <input type="hidden" name="op_id" value={op.id} />
        </ActionForm>
      ) : null}
    </div>
  );
}

function SlotEditor({
  slot,
  members,
  held,
  slotOf,
  away,
}: {
  /** Members on leave (logged leave or LOA status) on the op's day. */
  away: Set<string>;
  slot: OpSlot;
  members: MemberSummary[];
  held: Map<string, Set<string>>;
  slotOf: Map<string, OpSlot>;
}) {
  return (
    <li className="py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span title={slot.role.name} className={`w-12 shrink-0 font-mono text-xs ${slot.role.is_leader ? "text-accent" : "text-muted"}`}>
          {slot.role.code}
        </span>
        <ActionForm action={assignOpSlot} submitLabel="Set" buttonClassName="btn-ghost px-3 py-1.5 text-xs" className="flex min-w-0 flex-1 items-center gap-2 !space-y-0">
          <input type="hidden" name="op_slot_id" value={slot.id} />
          <select name="member_id" defaultValue={slot.member_id ?? ""} aria-label={`Member for ${slot.unit_label} ${slot.role.code}`} className={`${inputClass} min-w-0 flex-1 py-1.5`}>
            <option value="">— Open —</option>
            {members.map((m) => {
              const lacks = slot.required.filter((q) => !held.get(m.id)?.has(q));
              const other = slotOf.get(m.id);
              return (
                <option key={m.id} value={m.id}>
                  {m.rank?.code ?? ""} {m.callsign ?? m.discord_name}
                  {other && other.id !== slot.id ? ` (in ${other.unit_label} ${other.role.code})` : ""}
                  {lacks.length ? ` ⚠ ${lacks.join(",")}` : ""}
                  {away.has(m.id) || m.status === "loa" ? " · on leave" : ""}
                </option>
              );
            })}
          </select>
        </ActionForm>
        {slot.qual_override ? <span className="text-xs text-warn">override</span> : null}
        <ActionForm
          action={deleteOpSlot}
          submitLabel="×"
          buttonClassName="px-1 text-muted hover:text-accent-hover"
          confirmMessage={`Remove this ${slot.role.code} slot from the op?`}
          className="!space-y-0"
        >
          <input type="hidden" name="op_slot_id" value={slot.id} />
        </ActionForm>
      </div>
      <details className="ml-14 mt-1">
        <summary className="cursor-pointer text-xs text-muted hover:text-text">
          {slot.title ? `“${slot.title}”` : "Retitle"}
          {slot.required.length ? ` · needs ${slot.required.join(", ")}` : ""}
        </summary>
        <ActionForm action={retitleOpSlot} submitLabel="Save" buttonClassName="btn-ghost px-3 py-1.5 text-xs" className="mt-2 flex flex-wrap items-center gap-2 !space-y-0">
          <input type="hidden" name="op_slot_id" value={slot.id} />
          <input name="unit_label" defaultValue={slot.unit_label} aria-label="Unit" className={`${inputClass} w-40 py-1.5`} />
          <input name="title" defaultValue={slot.title ?? ""} placeholder="Title, e.g. Breacher" aria-label="Slot title" className={`${inputClass} w-44 py-1.5`} />
        </ActionForm>
      </details>
    </li>
  );
}
