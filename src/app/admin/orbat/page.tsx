import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addSlot, addUnit, assignSlot, deleteSlot, deleteUnit, renameUnit } from "@/app/admin/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { RankInsignia } from "@/components/insignia";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { listMembers, type MemberSummary } from "@/lib/records";
import { displayName, getOrbat, type OrbatSlot, type OrbatUnit } from "@/lib/roster";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "ORBAT editor" };

export default function OrbatEditorPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <RequireTier min="leader" next="/admin/orbat">
        {(viewer) => <Editor viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

type Ctx = {
  isAdmin: boolean;
  myUnitIds: Set<number>;
  members: MemberSummary[];
  roles: { id: number; code: string; name: string }[];
  roleReqs: Map<number, string[]>;
  heldQuals: Map<string, Set<string>>;
  holderSlot: Map<string, string>;
};

async function Editor({ viewer }: { viewer: CurrentProfile }) {
  const supabase = (await createClient())!;
  const [orbat, members, roles, reqs, quals] = await Promise.all([
    getOrbat(),
    listMembers(),
    supabase.from("roles").select("id, code, name").order("id"),
    supabase.from("role_requirements").select("role_id, qualification:qualifications(code)"),
    supabase.from("member_quals").select("member_id, qualification:qualifications(code)").eq("status", "approved"),
  ]);
  if (!orbat) return <p className="text-muted">The database is not connected.</p>;

  const roleReqs = new Map<number, string[]>();
  for (const r of (reqs.data ?? []) as unknown as { role_id: number; qualification: { code: string } }[]) {
    roleReqs.set(r.role_id, [...(roleReqs.get(r.role_id) ?? []), r.qualification.code]);
  }
  const heldQuals = new Map<string, Set<string>>();
  for (const q of (quals.data ?? []) as unknown as { member_id: string; qualification: { code: string } }[]) {
    if (!heldQuals.has(q.member_id)) heldQuals.set(q.member_id, new Set());
    heldQuals.get(q.member_id)!.add(q.qualification.code);
  }

  // Which units a leader may assign in: the squad holding their own slot.
  const parentOf = new Map<number, OrbatUnit | null>();
  const units: OrbatUnit[] = [];
  const index = (u: OrbatUnit, parent: OrbatUnit | null) => {
    parentOf.set(u.id, parent);
    units.push(u);
    u.children.forEach((c) => index(c, u));
  };
  orbat.roots.forEach((r) => index(r, null));
  const squadOf = (u: OrbatUnit | null | undefined): OrbatUnit | null =>
    !u ? null : u.kind === "squad" ? u : squadOf(parentOf.get(u.id));
  const holderSlot = new Map<string, string>();
  let mySquad: OrbatUnit | null = null;
  for (const u of units) {
    for (const s of u.slots) {
      if (s.holder) holderSlot.set(s.holder.id, `${squadOf(u)?.callsign ?? u.name} ${s.roleCode}`);
      if (s.holder?.id === viewer.id) mySquad = squadOf(u);
    }
  }
  const myUnitIds = new Set<number>();
  if (mySquad) {
    const collect = (u: OrbatUnit) => {
      myUnitIds.add(u.id);
      u.children.forEach(collect);
    };
    collect(mySquad);
  }

  const ctx: Ctx = {
    isAdmin: hasTier(viewer, "admin"),
    myUnitIds,
    members: members.filter((m) => m.status !== "discharged"),
    roles: (roles.data ?? []) as Ctx["roles"],
    roleReqs,
    heldQuals,
    holderSlot,
  };
  const unassigned = ctx.members.filter((m) => !holderSlot.has(m.id));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="display text-2xl">ORBAT editor</h2>
          <p className="mt-1 text-sm text-muted">
            {ctx.isAdmin
              ? "Assign members to slots and change the structure. Changes show on the public ORBAT right away."
              : mySquad
                ? `You can assign members within ${mySquad.callsign ?? mySquad.name}.`
                : "You need a slot in a squad before you can assign members. Ask an admin."}
          </p>
        </div>
        <Link href="/orbat" className="btn-ghost px-4 py-2">View public ORBAT</Link>
      </div>

      {unassigned.length > 0 ? (
        <div className="card p-4 text-sm">
          <span className="text-muted">Unassigned members: </span>
          {unassigned.map((m, i) => (
            <span key={m.id}>
              {i > 0 ? ", " : ""}
              <Link href={`/members/${m.id}`} className="hover:text-accent-hover">
                {m.rank?.code} {m.callsign ?? m.discord_name}
              </Link>
            </span>
          ))}
        </div>
      ) : null}

      {orbat.roots.map((root) => (
        <UnitEditor key={root.id} unit={root} ctx={ctx} depth={0} />
      ))}
    </div>
  );
}

function UnitEditor({ unit, ctx, depth }: { unit: OrbatUnit; ctx: Ctx; depth: number }) {
  const canAssign = ctx.isAdmin || ctx.myUnitIds.has(unit.id);
  return (
    <section className={`card p-4 ${depth === 0 ? "" : "bg-bg/50"}`} aria-label={unit.name}>
      <header className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">{unit.kind}</span>
        {ctx.isAdmin && unit.kind !== "platoon" ? (
          <ActionForm action={renameUnit} submitLabel="Rename" className="flex flex-1 flex-wrap items-center gap-2 !space-y-0">
            <input type="hidden" name="unit_id" value={unit.id} />
            <input name="name" defaultValue={unit.name} aria-label="Unit name" className={`${inputClass} w-36`} />
            <input name="callsign" defaultValue={unit.callsign ?? ""} placeholder="Callsign" aria-label="Callsign" className={`${inputClass} w-20`} />
          </ActionForm>
        ) : (
          <h3 className="display flex-1 text-lg">
            {unit.name} {unit.callsign ? <span className="font-mono text-sm text-accent">{unit.callsign}</span> : null}
          </h3>
        )}
        {ctx.isAdmin && unit.kind !== "platoon" ? (
          <ActionForm
            action={deleteUnit}
            submitLabel="Delete"
            buttonClassName="text-xs text-muted hover:text-accent-hover"
            confirmMessage={`Delete ${unit.name} and all its slots?`}
            className="!space-y-0"
          >
            <input type="hidden" name="unit_id" value={unit.id} />
          </ActionForm>
        ) : null}
      </header>

      {unit.slots.length > 0 ? (
        <ul className="mt-3 divide-y divide-border/60">
          {unit.slots.map((s) => (
            <SlotEditor key={s.id} slot={s} ctx={ctx} canAssign={canAssign} />
          ))}
        </ul>
      ) : null}

      {ctx.isAdmin ? (
        <div className="mt-3 flex flex-wrap gap-6 border-t border-border/60 pt-3">
          <ActionForm action={addSlot} submitLabel="Add slot" className="flex items-center gap-2 !space-y-0">
            <input type="hidden" name="unit_id" value={unit.id} />
            <select name="role_id" defaultValue="" aria-label="Role for new slot" className={`${inputClass} w-56`}>
              <option value="" disabled>Role…</option>
              {ctx.roles.map((r) => (
                <option key={r.id} value={r.id}>{r.code} · {r.name}</option>
              ))}
            </select>
          </ActionForm>
          {unit.kind === "platoon" || unit.kind === "squad" || unit.kind === "element" ? (
            <ActionForm action={addUnit} submitLabel={`Add ${unit.kind === "platoon" ? "element" : "team"}`} className="flex flex-wrap items-center gap-2 !space-y-0">
              <input type="hidden" name="parent_id" value={unit.id} />
              <input name="name" placeholder={unit.kind === "platoon" ? "e.g. 1-3 Rifle Squad" : "e.g. Charlie"} aria-label="New unit name" className={`${inputClass} w-44`} />
              <input name="callsign" placeholder="Callsign" aria-label="New unit callsign" className={`${inputClass} w-24`} />
              <select name="kind" defaultValue={unit.kind === "platoon" ? "squad" : "fireteam"} aria-label="New unit type" className={`${inputClass} w-32`}>
                <option value="squad">Squad</option>
                <option value="fireteam">Fireteam</option>
                <option value="element">Element</option>
                <option value="hq">HQ</option>
              </select>
            </ActionForm>
          ) : null}
        </div>
      ) : null}

      {unit.children.length > 0 ? (
        <div className={`mt-4 grid gap-4 ${depth === 0 ? "xl:grid-cols-2" : ""}`}>
          {unit.children.map((c) => (
            <div key={c.id} className={`min-w-0 ${depth === 0 && c.kind === "hq" ? "xl:col-span-2" : ""}`}>
              <UnitEditor unit={c} ctx={ctx} depth={depth + 1} />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function SlotEditor({ slot, ctx, canAssign }: { slot: OrbatSlot; ctx: Ctx; canAssign: boolean }) {
  const h = slot.holder;
  const required = ctx.roleReqs.get(slot.roleId) ?? [];
  const missing = h ? required.filter((q) => !ctx.heldQuals.get(h.id)?.has(q)) : [];
  return (
    <li className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span title={slot.roleName} className={`w-14 shrink-0 font-mono text-xs ${slot.isLeader ? "text-accent" : "text-muted"}`}>
        {slot.roleCode}
      </span>
      <span className="flex min-w-40 flex-1 items-center gap-2">
        {h ? (
          <>
            <RankInsignia code={h.rank_code} size={16} />
            <Link href={`/members/${h.id}`} className="hover:text-accent-hover">
              {h.rank_code} {displayName(h)}
            </Link>
            {missing.length > 0 ? (
              <span className="text-xs text-warn" title="Holder lacks the role's required qualifications">
                lacks {missing.join(", ")}
              </span>
            ) : null}
          </>
        ) : (
          <span className="italic text-muted/60">Vacant</span>
        )}
      </span>
      {canAssign ? (
        <ActionForm action={assignSlot} submitLabel="Set" className="flex items-center gap-2 !space-y-0">
          <input type="hidden" name="slot_id" value={slot.id} />
          <select name="member_id" defaultValue={h?.id ?? ""} aria-label={`Member for ${slot.roleCode} slot`} className={`${inputClass} w-52`}>
            <option value="">— Vacant —</option>
            {ctx.members.map((m) => {
              const elsewhere = ctx.holderSlot.get(m.id);
              const lacks = required.filter((q) => !ctx.heldQuals.get(m.id)?.has(q));
              return (
                <option key={m.id} value={m.id}>
                  {m.rank?.code ?? ""} {m.callsign ?? m.discord_name}
                  {elsewhere && m.id !== h?.id ? ` (in ${elsewhere})` : ""}
                  {lacks.length ? ` ⚠ ${lacks.join(",")}` : ""}
                </option>
              );
            })}
          </select>
        </ActionForm>
      ) : null}
      {ctx.isAdmin ? (
        <ActionForm
          action={deleteSlot}
          submitLabel="×"
          buttonClassName="px-1 text-muted hover:text-accent-hover"
          confirmMessage={`Remove this ${slot.roleCode} slot?`}
          className="!space-y-0"
        >
          <input type="hidden" name="slot_id" value={slot.id} />
        </ActionForm>
      ) : null}
    </li>
  );
}
