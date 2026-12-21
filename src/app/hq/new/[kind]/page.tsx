import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { submitRequest } from "@/app/hq/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import type { CurrentProfile } from "@/lib/auth";
import { getOrbat, slotIndex } from "@/lib/roster";
import { isKind, kinds, shops, type Kind } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "New request" };

export default function NewRequestPage({ params }: PageProps<"/hq/new/[kind]">) {
  return (
    <Suspense fallback={<BannerSkeleton />}>
      <RequireTier min="member" next="/hq">
        {(viewer) => <Form params={params} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

const label = "label-mono mb-1.5 block text-muted";

async function Form({ params, viewer }: { params: PageProps<"/hq/new/[kind]">["params"]; viewer: CurrentProfile }) {
  const kind = (await params).kind;
  if (!isKind(kind)) notFound();
  const k = kinds[kind];
  const shop = shops[k.shop];

  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(shop.art)}
        eyebrow={<>{shop.code} · {shop.name}</>}
        title={k.label}
        back={{ href: `/hq#${k.shop}`, label: "HQ" }}
      >
        <p className="text-lg text-muted">{k.help}</p>
        {k.effect ? <p className="mt-2 text-sm text-text/80">{k.effect}</p> : null}
      </PageBanner>
      <div className="mx-auto max-w-2xl px-5 py-12">
        <ActionForm action={submitRequest} submitLabel={`Send to ${shop.code}`} buttonClassName="btn-primary px-6 py-2.5" className="card space-y-5 p-6">
          <input type="hidden" name="kind" value={kind} />
          <ExtraField kind={kind} viewer={viewer} />
          <div>
            <label htmlFor="subject" className={label}>Title</label>
            <input id="subject" name="subject" required minLength={3} maxLength={120} defaultValue={k.title} className={inputClass} />
          </div>
          <div>
            <label htmlFor="details" className={label}>Details</label>
            <textarea id="details" name="details" rows={5} maxLength={2000} className={inputClass} placeholder="Anything staff should know." />
          </div>
        </ActionForm>
      </div>
    </>
  );
}

async function ExtraField({ kind, viewer }: { kind: Kind; viewer: CurrentProfile }) {
  const field = kinds[kind].field;
  if (field === "none") return null;

  if (field === "status") {
    const options = [
      { value: "reserve", label: "Move to the reserve" },
      { value: "active", label: "Return to active duty" },
      { value: "discharged", label: "Leave the unit (separation)" },
    ].filter((o) => o.value !== viewer.status);
    return (
      <div>
        <label htmlFor="status" className={label}>I want to</label>
        <select id="status" name="status" required className={inputClass}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <p className="mt-1.5 text-xs text-muted">You are currently <span className="text-text">{viewer.status}</span>.</p>
      </div>
    );
  }

  if (field === "slot") {
    const supabase = await createClient();
    const [orbat, { data: open }] = await Promise.all([getOrbat(), supabase!.rpc("vacant_slots_for_me")]);
    const index = orbat ? slotIndex(orbat) : null;
    const missing = new Map(((open ?? []) as { slot_id: number; missing: string[] }[]).map((o) => [o.slot_id, o.missing]));
    const vacant = index ? [...index.bySlot.values()].filter((s) => !s.slot.holder && missing.has(s.slot.id)) : [];
    const current = index?.byMember.get(viewer.id);
    if (vacant.length === 0) return <p className="text-sm text-warn">There are no vacant slots right now. Say what you want in the details and S1 will look at it.</p>;
    const groups = new Map<string, typeof vacant>();
    for (const s of vacant) groups.set(s.label, [...(groups.get(s.label) ?? []), s]);
    const firstOpen = vacant.find((s) => missing.get(s.slot.id)?.length === 0);
    return (
      <div>
        <label htmlFor="slot_id" className={label}>Slot you want</label>
        <select id="slot_id" name="slot_id" required defaultValue={firstOpen?.slot.id ?? ""} className={inputClass}>
          {firstOpen ? null : <option value="">Choose…</option>}
          {[...groups].map(([group, slots]) => (
            <optgroup key={group} label={group}>
              {slots.map((s) => {
                const needs = missing.get(s.slot.id) ?? [];
                return (
                  <option key={s.slot.id} value={s.slot.id} disabled={needs.length > 0}>
                    {s.slot.title ?? s.slot.roleName} ({s.slot.roleCode}){needs.length ? ` · needs ${needs.join(", ")}` : ""}
                  </option>
                );
              })}
            </optgroup>
          ))}
        </select>
        <p className="mt-1.5 text-xs text-muted">
          {current ? <>You hold {current.slot.roleName}, {current.label}. </> : "You do not hold a slot yet. "}
          Slots greyed out need a qualification first: ask S3 for training or a check ride.
        </p>
      </div>
    );
  }

  // Qualifications from the catalogue, minus those already held.
  const supabase = await createClient();
  const [{ data: quals }, { data: held }] = await Promise.all([
    supabase!.from("qualifications").select("id, code, name").order("name"),
    supabase!.from("member_quals").select("qualification_id").eq("member_id", viewer.id).eq("status", "approved"),
  ]);
  const have = new Set((held ?? []).map((h) => h.qualification_id));
  const options = (quals ?? []).filter((q) => !have.has(q.id));
  return (
    <div>
      <label htmlFor="qualification_id" className={label}>Qualification</label>
      <select id="qualification_id" name="qualification_id" required className={inputClass}>
        {options.map((q) => <option key={q.id} value={q.id}>{q.name} ({q.code})</option>)}
      </select>
    </div>
  );
}
