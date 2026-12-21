import type { Metadata } from "next";
import { Suspense } from "react";
import { saveAward, saveLoadout, saveQualification, saveRequirements } from "@/app/admin/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { RankInsignia } from "@/components/insignia";
import { Ribbon } from "@/components/ribbon";
import { ConsoleBar, SectionHeading } from "@/components/section-heading";
import { getCatalogue } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "Catalogue" };

export default function CataloguePage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <RequireTier min="admin" next="/admin/catalogue">
        {() => <Catalogue />}
      </RequireTier>
    </Suspense>
  );
}

async function Catalogue() {
  const supabase = (await createClient())!;
  const [{ ranks, quals, awards }, roles, roleReqs, rankReqs] = await Promise.all([
    getCatalogue(),
    supabase.from("roles").select("id, code, name, loadout").order("id"),
    supabase.from("role_requirements").select("role_id, qualification_id"),
    supabase.from("rank_requirements").select("rank_id, qualification_id"),
  ]);
  const group = (rows: { qualification_id: number }[] | null, key: string) => {
    const m = new Map<number, Set<number>>();
    for (const r of (rows ?? []) as unknown as Record<string, number>[]) {
      if (!m.has(r[key])) m.set(r[key], new Set());
      m.get(r[key])!.add(r.qualification_id);
    }
    return m;
  };
  const byRole = group(roleReqs.data, "role_id");
  const byRank = group(rankReqs.data, "rank_id");

  return (
    <div className="space-y-12">
      <ConsoleBar>
        Role requirements lock op slots; rank requirements gate promotions. Open a role or rank to change what it needs.
      </ConsoleBar>

      <section>
        <SectionHeading n={1} aside={<span className="label-mono text-muted">{quals.length} in the catalogue</span>}>Qualifications</SectionHeading>
        <div className="mt-5 space-y-2">
          {quals.map((q) => (
            <div key={q.id} className="rounded-sm border border-border bg-surface/50 p-3">
              <ActionForm action={saveQualification} submitLabel="Save" className="flex flex-wrap items-center gap-2 !space-y-0">
                <input type="hidden" name="id" value={q.id} />
                <input name="code" defaultValue={q.code} aria-label="Code" className={`${inputClass} w-24 font-mono`} />
                <input name="name" defaultValue={q.name} aria-label="Name" className={`${inputClass} w-56`} />
                <input name="description" defaultValue={q.description ?? ""} placeholder="Description" aria-label="Description" className={`${inputClass} min-w-48 flex-1`} />
              </ActionForm>
            </div>
          ))}
          <div className="rounded-sm border border-dashed border-border p-3">
            <ActionForm action={saveQualification} submitLabel="Add qualification" className="flex flex-wrap items-center gap-2 !space-y-0">
              <input name="code" placeholder="CODE" aria-label="New qualification code" className={`${inputClass} w-24 font-mono`} />
              <input name="name" placeholder="Name" aria-label="New qualification name" className={`${inputClass} w-56`} />
              <input name="description" placeholder="Description" aria-label="New qualification description" className={`${inputClass} min-w-48 flex-1`} />
            </ActionForm>
          </div>
        </div>
      </section>

      <section>
        <SectionHeading n={2}>Awards</SectionHeading>
        <p className="mt-2 text-sm text-muted">
          Ribbon: 1–7 hex colours, left to right, separated by commas. Lower precedence is worn first.
        </p>
        <div className="mt-5 space-y-2">
          {awards.map((a) => (
            <div key={a.id} className="rounded-sm border border-border bg-surface/50 p-3">
              <ActionForm action={saveAward} submitLabel="Save" className="flex flex-wrap items-center gap-2 !space-y-0">
                <input type="hidden" name="id" value={a.id} />
                <Ribbon colors={a.ribbon_colors} title={a.name} />
                <input name="name" defaultValue={a.name} aria-label="Award name" className={`${inputClass} w-56`} />
                <input name="precedence" type="number" defaultValue={a.precedence} aria-label="Precedence" className={`${inputClass} w-20`} />
                <input name="ribbon_colors" defaultValue={a.ribbon_colors.join(", ")} aria-label="Ribbon colours" className={`${inputClass} w-64 font-mono text-xs`} />
                <input name="description" defaultValue={a.description ?? ""} placeholder="Description" aria-label="Award description" className={`${inputClass} min-w-48 flex-1`} />
              </ActionForm>
            </div>
          ))}
          <div className="rounded-sm border border-dashed border-border p-3">
            <ActionForm action={saveAward} submitLabel="Add award" className="flex flex-wrap items-center gap-2 !space-y-0">
              <input name="name" placeholder="Name" aria-label="New award name" className={`${inputClass} w-56`} />
              <input name="precedence" type="number" defaultValue={100} aria-label="New award precedence" className={`${inputClass} w-20`} />
              <input name="ribbon_colors" placeholder="#c8102e, #0a0a0b" aria-label="New award ribbon colours" className={`${inputClass} w-64 font-mono text-xs`} />
              <input name="description" placeholder="Description" aria-label="New award description" className={`${inputClass} min-w-48 flex-1`} />
            </ActionForm>
          </div>
        </div>
      </section>

      <section>
        <SectionHeading n={3}>Role requirements and loadouts</SectionHeading>
        <p className="mt-3 text-sm text-muted">The loadout is shown to whoever holds the role in an op, under Your sign-up.</p>
        <div className="mt-5 grid gap-2 md:grid-cols-2">
          {((roles.data ?? []) as { id: number; code: string; name: string; loadout: string | null }[]).map((r) => (
            <Requirements key={r.id} target="role" id={r.id} quals={quals} selected={byRole.get(r.id)} loadout={r.loadout ?? ""}>
              <span className="w-16 font-mono text-accent">{r.code}</span>
              <span className="text-sm">{r.name}</span>
            </Requirements>
          ))}
        </div>
      </section>

      <section>
        <SectionHeading n={4}>Rank requirements</SectionHeading>
        <div className="mt-5 grid gap-2 md:grid-cols-2">
          {ranks.map((r) => (
            <Requirements key={r.id} target="rank" id={r.id} quals={quals} selected={byRank.get(r.id)}>
              <RankInsignia code={r.code} size={18} />
              <span className="w-12 font-mono">{r.code}</span>
              <span className="text-sm">{r.name}</span>
            </Requirements>
          ))}
        </div>
      </section>
    </div>
  );
}

function Requirements({
  target,
  id,
  quals,
  selected,
  loadout,
  children,
}: {
  /** Roles only: the kit list, edited alongside the requirements. */
  loadout?: string;
  target: "role" | "rank";
  id: number;
  quals: { id: number; code: string; name: string }[];
  selected: Set<number> | undefined;
  children: React.ReactNode;
}) {
  return (
    <details className="group rounded-sm border border-border bg-surface/50 p-3 open:border-accent/50">
      <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        {children}
        <span className="ml-auto font-mono text-xs text-muted">
          {quals.filter((q) => selected?.has(q.id)).map((q) => q.code).join(" · ") || "none"}
          {loadout ? " · kit" : ""}
        </span>
        <span aria-hidden className="text-muted transition-transform group-open:rotate-90">›</span>
      </summary>
      <ActionForm action={saveRequirements} submitLabel="Save requirements" className="mt-3">
        <input type="hidden" name="target" value={target} />
        <input type="hidden" name="id" value={id} />
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
          {quals.map((q) => (
            <label key={q.id} className="flex items-center gap-2 text-sm" title={q.name}>
              <input type="checkbox" name="qualification_id" value={q.id} defaultChecked={selected?.has(q.id)} className="accent-accent" />
              <span className="font-mono">{q.code}</span>
            </label>
          ))}
        </div>
      </ActionForm>
      {loadout !== undefined ? (
        <ActionForm action={saveLoadout} submitLabel="Save loadout" className="mt-4 border-t border-border pt-4">
          <input type="hidden" name="id" value={id} />
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Loadout</span>
            <textarea name="loadout" rows={3} maxLength={1000} defaultValue={loadout} placeholder="Primary, sidearm, magazines, grenades, kit items" className={inputClass} />
          </label>
        </ActionForm>
      ) : null}
    </details>
  );
}
