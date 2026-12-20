import Link from "next/link";
import { RankInsignia } from "@/components/insignia";
import { displayName, type Orbat, type OrbatSlot, type OrbatUnit } from "@/lib/roster";

const statusDot: Record<string, string> = {
  active: "bg-ok",
  loa: "bg-warn",
  reserve: "bg-muted",
  discharged: "bg-border",
};
const statusLabel: Record<string, string> = { active: "Active", loa: "Leave of absence", reserve: "Reserve", discharged: "Discharged" };

/** Read-only ORBAT tree. Member names link to their records. */
export function OrbatChart({ orbat }: { orbat: Orbat }) {
  return (
    <div className="space-y-10">
      {orbat.roots.map((root) => (
        <RootUnit key={root.id} unit={root} />
      ))}
    </div>
  );
}

function RootUnit({ unit }: { unit: OrbatUnit }) {
  const hq = unit.children.filter((c) => c.kind === "hq");
  const rest = unit.children.filter((c) => c.kind !== "hq");
  return (
    <div className="flex flex-col items-center">
      {unit.slots.length > 0 ? <UnitCard unit={{ ...unit, children: [] }} /> : null}
      {hq.map((h) => (
        <div key={h.id} className="w-full max-w-xl">
          <UnitCard unit={h} accent />
        </div>
      ))}
      {rest.length > 0 ? (
        <>
          <div className="h-8 w-px bg-border" aria-hidden />
          <div className={`relative grid w-full gap-6 pt-8 ${rest.length > 1 ? "md:grid-cols-2" : ""} ${rest.length > 2 ? "xl:grid-cols-3" : ""}`}>
            <div className="absolute left-[12%] right-[12%] top-0 hidden h-px bg-border md:block" aria-hidden />
            {rest.map((sq) => (
              <div key={sq.id} className="relative">
                <div className="absolute -top-8 left-1/2 hidden h-8 w-px bg-border md:block" aria-hidden />
                <UnitCard unit={sq} />
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function UnitCard({ unit, accent }: { unit: OrbatUnit; accent?: boolean }) {
  return (
    <section className={`card p-5 ${accent ? "border-accent/50" : ""}`} aria-label={unit.name}>
      <header className="flex items-baseline justify-between gap-3">
        <h3 className="display text-xl">{unit.name}</h3>
        {unit.callsign ? <span className="font-mono text-sm text-accent">{unit.callsign}</span> : null}
      </header>
      {unit.slots.length > 0 ? (
        <ul className="mt-3 divide-y divide-border/60">
          {unit.slots.map((s) => (
            <SlotRow key={s.id} slot={s} />
          ))}
        </ul>
      ) : null}
      {unit.children.length > 0 ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {unit.children.map((child) => (
            <div key={child.id} className="rounded-sm border border-border bg-bg/60 p-3">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
                {child.name}
                {child.callsign ? <span className="text-accent"> {child.callsign}</span> : null}
              </p>
              <ul className="mt-2 divide-y divide-border/60">
                {child.slots.map((s) => (
                  <SlotRow key={s.id} slot={s} compact />
                ))}
              </ul>
              {child.children.length > 0 ? (
                <div className="mt-2 space-y-2">
                  {child.children.map((g) => (
                    <UnitCard key={g.id} unit={g} />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function SlotRow({ slot, compact }: { slot: OrbatSlot; compact?: boolean }) {
  const h = slot.holder;
  const role = (
    <span
      title={slot.title ?? slot.roleName}
      className={`shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[11px] ${
        slot.isLeader ? "border-accent/60 text-text" : "border-border text-muted"
      }`}
    >
      {slot.roleCode}
    </span>
  );
  if (!h) {
    return (
      <li className={`flex items-center gap-2 ${compact ? "py-1.5" : "py-2"} text-sm text-muted/60`}>
        <span className="h-5 w-5 shrink-0 rounded-sm border border-dashed border-border" aria-hidden />
        <span className="flex-1 truncate italic">Vacant · {slot.title ?? slot.roleName}</span>
        {role}
      </li>
    );
  }
  return (
    <li className={`flex items-center gap-2 ${compact ? "py-1.5" : "py-2"} text-sm`}>
      <RankInsignia code={h.rank_code} name={h.rank_name} size={20} className="text-text" />
      <Link href={`/members/${h.id}`} className="flex min-w-0 flex-1 items-center gap-2 hover:text-accent-hover">
        <span className="font-mono text-xs text-accent">{h.rank_code}</span>
        <span className="truncate">{displayName(h)}</span>
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot[h.status] ?? "bg-muted"}`}
          title={statusLabel[h.status]}
          aria-label={statusLabel[h.status]}
        />
      </Link>
      {role}
    </li>
  );
}
