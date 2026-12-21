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

/** Every slot in a unit and the units under it. */
function slotsIn(unit: OrbatUnit): OrbatSlot[] {
  return [...unit.slots, ...unit.children.flatMap(slotsIn)];
}

/**
 * Read-only ORBAT: command as a strip of slot cards, then each squad as a
 * numbered panel with its fireteams. Member names link to their records.
 */
export function OrbatChart({ orbat }: { orbat: Orbat }) {
  return (
    <div className="space-y-16">
      {orbat.roots.map((root) => (
        <RootUnit key={root.id} unit={root} />
      ))}
    </div>
  );
}

function RootUnit({ unit }: { unit: OrbatUnit }) {
  const hq = unit.children.filter((c) => c.kind === "hq");
  const rest = unit.children.filter((c) => c.kind !== "hq");
  const command = [...(unit.slots.length ? [{ ...unit, children: [] }] : []), ...hq];
  return (
    <div>
      {command.map((h) => (
        <CommandStrip key={h.id} unit={h} />
      ))}
      {rest.length > 0 ? (
        <>
          {/* Connector from command down to the squads. */}
          <div className="relative hidden h-12 md:block" aria-hidden>
            <span className="absolute left-1/2 top-0 h-6 w-px bg-accent/50" />
            <span
              className="absolute top-6 h-px bg-border"
              style={{ left: `${50 / rest.length}%`, right: `${50 / rest.length}%` }}
            />
            {rest.map((_, i) => (
              <span key={i} className="absolute top-6 h-6 w-px bg-border" style={{ left: `${((i + 0.5) * 100) / rest.length}%` }} />
            ))}
          </div>
          <div className={`mt-10 grid gap-6 md:mt-0 ${rest.length > 1 ? "md:grid-cols-2" : ""} ${rest.length > 2 ? "xl:grid-cols-3" : ""}`}>
            {rest.map((sq, i) => (
              <SquadPanel key={sq.id} unit={sq} n={i + 1} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Fill count with a thin bar. */
function Fill({ slots }: { slots: OrbatSlot[] }) {
  const filled = slots.filter((s) => s.holder).length;
  const pct = slots.length ? (filled / slots.length) * 100 : 0;
  return (
    <div className="w-24 shrink-0 text-right" title={`${filled} of ${slots.length} slots filled`}>
      <p className="font-mono text-sm">
        {filled}
        <span className="text-muted">/{slots.length}</span>
      </p>
      <div className="mt-1.5 h-0.5 bg-surface-2" aria-hidden>
        <div data-fill className="h-0.5 bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function CommandStrip({ unit }: { unit: OrbatUnit }) {
  return (
    <section aria-label={unit.name} className="relative rounded-sm border border-accent/40 bg-surface/50">
      <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden />
      <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
        <div>
          <p className="label-mono text-accent">Command{unit.callsign ? ` · ${unit.callsign}` : ""}</p>
          <h2 className="display mt-1 text-2xl">{unit.name}</h2>
        </div>
        <Fill slots={unit.slots} />
      </header>
      <ul className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
        {unit.slots.map((s) => (
          <SlotCard key={s.id} slot={s} />
        ))}
      </ul>
    </section>
  );
}

/** A command slot as a small card: role, holder, role name. */
function SlotCard({ slot }: { slot: OrbatSlot }) {
  const h = slot.holder;
  return (
    <li className="bg-bg p-4">
      <p className="flex items-center justify-between gap-2">
        <span className={`font-mono text-xs ${slot.isLeader ? "text-accent" : "text-muted"}`}>{slot.roleCode}</span>
        {h ? <StatusDot status={h.status} /> : null}
      </p>
      {h ? (
        <Link href={`/members/${h.id}`} className="mt-3 flex items-center gap-2 hover:text-accent-hover">
          <RankInsignia code={h.rank_code} name={h.rank_name} size={20} className="text-text" />
          <span className="min-w-0 truncate font-display text-lg font-semibold uppercase tracking-wide">
            <span className="text-accent">{h.rank_code}</span> {displayName(h)}
          </span>
        </Link>
      ) : (
        <p className="mt-3 font-display text-lg uppercase tracking-wide text-muted/50">Vacant</p>
      )}
      <p className="mt-1 truncate text-xs text-muted">{slot.title ?? slot.roleName}</p>
    </li>
  );
}

function SquadPanel({ unit, n }: { unit: OrbatUnit; n: number }) {
  const slots = slotsIn(unit);
  return (
    <section data-reveal aria-label={unit.name} className="group relative overflow-hidden rounded-sm border border-border bg-surface/40 transition-colors hover:border-muted/60">
      <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-500 group-hover:scale-x-100" />
      <header className="flex items-center gap-4 border-b border-border px-5 py-4">
        <span className="font-display text-4xl font-bold leading-none text-accent">{unit.callsign ?? String(n).padStart(2, "0")}</span>
        <div className="min-w-0 flex-1">
          <p className="label-mono text-muted">Squad {String(n).padStart(2, "0")}</p>
          <h2 className="display truncate text-xl">{unit.name}</h2>
        </div>
        <Fill slots={slots} />
      </header>
      {unit.slots.length > 0 ? (
        <ul className="divide-y divide-border/60 px-5 py-1">
          {unit.slots.map((s) => (
            <SlotRow key={s.id} slot={s} />
          ))}
        </ul>
      ) : null}
      {unit.children.length > 0 ? (
        <div className="grid gap-px border-t border-border bg-border sm:grid-cols-2">
          {unit.children.map((team) => (
            <Team key={team.id} unit={team} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function Team({ unit }: { unit: OrbatUnit }) {
  const slots = slotsIn(unit);
  return (
    <div className="bg-bg/80 px-4 py-3">
      <p className="flex items-center justify-between gap-2">
        <span className="label-mono text-text">
          {unit.name}
          {unit.callsign ? <span className="text-accent"> {unit.callsign}</span> : null}
        </span>
        <span className="font-mono text-[11px] text-muted">
          {slots.filter((s) => s.holder).length}/{slots.length}
        </span>
      </p>
      <ul className="mt-1 divide-y divide-border/50">
        {unit.slots.map((s) => (
          <SlotRow key={s.id} slot={s} compact />
        ))}
      </ul>
      {unit.children.map((g) => (
        <div key={g.id} className="mt-2 border-l border-border pl-3">
          <Team unit={g} />
        </div>
      ))}
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  return (
    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot[status] ?? "bg-muted"}`} title={statusLabel[status]} aria-label={statusLabel[status]} />
  );
}

function SlotRow({ slot, compact }: { slot: OrbatSlot; compact?: boolean }) {
  const h = slot.holder;
  const role = (
    <span
      title={slot.title ?? slot.roleName}
      className={`w-11 shrink-0 font-mono text-[11px] ${slot.isLeader ? "text-accent" : "text-muted"}`}
    >
      {slot.roleCode}
    </span>
  );
  const pad = compact ? "py-1.5" : "py-2.5";
  if (!h) {
    return (
      <li className={`flex items-center gap-2 ${pad} text-sm`}>
        {role}
        <span className="min-w-0 flex-1 truncate text-muted/50">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-[2px] border border-dashed border-muted/50 align-middle" aria-hidden />
          {slot.title ?? slot.roleName}
        </span>
      </li>
    );
  }
  return (
    <li className={`flex items-center gap-2 ${pad} text-sm`}>
      {role}
      <Link href={`/members/${h.id}`} className="flex min-w-0 flex-1 items-center gap-2 hover:text-accent-hover">
        <RankInsignia code={h.rank_code} name={h.rank_name} size={16} className="shrink-0 text-text" />
        <span className="font-mono text-xs text-accent">{h.rank_code}</span>
        <span className="truncate font-medium">{displayName(h)}</span>
        <StatusDot status={h.status} />
      </Link>
    </li>
  );
}
