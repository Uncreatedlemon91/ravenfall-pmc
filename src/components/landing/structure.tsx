import Link from "next/link";
import { orbatPreview, roleNames } from "@/content/orbat";
import { getOrbat, type Orbat } from "@/lib/roster";
import { Section } from "./section";

type Chip = { code: string; filled?: boolean; lead?: boolean };
type Element = { name: string; callsign?: string | null; chips: Chip[]; teams: { name: string; chips: Chip[] }[] };

const leadRoles = new Set(["PL", "PSG", "SL", "FTL"]);

type ChartData = { hq: Element; squads: Element[]; filled?: string };

/** The standing ORBAT shape from src/content/orbat.ts, for when the database is unavailable. */
export function fromPreview(): ChartData {
  const chip = (code: string): Chip => ({ code, lead: leadRoles.has(code) });
  return {
    hq: { name: orbatPreview.hq.name, chips: orbatPreview.hq.roles.map(chip), teams: [] },
    squads: orbatPreview.squads.map((s) => ({
      name: s.name,
      callsign: s.callsign,
      chips: [chip(s.leader)],
      teams: s.teams.map((t) => ({ name: t.name, chips: t.roles.map(chip) })),
    })),
  };
}

function fromLive(orbat: Orbat): ChartData | null {
  const platoon = orbat.roots[0];
  if (!platoon) return null;
  const chips = (slots: Orbat["roots"][number]["slots"]): Chip[] =>
    slots.map((s) => ({ code: s.roleCode, filled: Boolean(s.holder), lead: s.isLeader }));
  const hqUnit = platoon.children.find((c) => c.kind === "hq");
  return {
    hq: { name: hqUnit?.name ?? "Platoon HQ", chips: chips(hqUnit?.slots ?? []), teams: [] },
    squads: platoon.children
      .filter((c) => c.kind !== "hq")
      .map((sq) => ({
        name: sq.name.replace(/^\d-\d\s+/, ""),
        callsign: sq.callsign,
        chips: chips(sq.slots),
        teams: sq.children.map((t) => ({ name: t.name, chips: chips(t.slots) })),
      })),
    filled: `${orbat.totals.filled}/${orbat.totals.slots} slots filled`,
  };
}

export async function Structure() {
  const orbat = await getOrbat();
  const data = (orbat && orbat.totals.slots > 0 && fromLive(orbat)) || fromPreview();
  const live = Boolean(data.filled);

  return (
    <Section
      id="structure"
      eyebrow="Order of battle"
      title="Structure"
      intro="We field as a Bellum Ranger platoon: headquarters, rifle squads of nine and fireteams of four. Each kit is a qualification you earn."
    >
      <StructureChart data={data} />
      <div className="mt-8 flex flex-col items-center gap-3 text-center text-sm text-muted">
        {live ? (
          <p>
            <span className="font-mono text-text">{data.filled}</span>. Open slots are open seats for new operators.
          </p>
        ) : (
          <p>Room to grow: Weapons Squad, Ranger Reconnaissance, mortar and sniper teams.</p>
        )}
        <Link href="/orbat" className="btn-ghost">
          View full ORBAT
        </Link>
      </div>
    </Section>
  );
}

/** The compact platoon chart: HQ on top, squads and fireteams below, roles as chips. */
export function StructureChart({ data }: { data: ChartData }) {
  const live = Boolean(data.filled);
  return (
    <div className="flex flex-col items-center">
      <ElementCard element={data.hq} accent />
      <div className="h-8 w-px bg-border" aria-hidden />
      <div className="relative grid w-full gap-6 pt-8 md:grid-cols-2">
        <div className="absolute left-1/4 right-1/4 top-0 hidden h-px bg-border md:block" aria-hidden />
        {data.squads.map((sq) => (
          <div key={`${sq.callsign}-${sq.name}`} className="relative flex flex-col items-center">
            <div className="absolute -top-8 hidden h-8 w-px bg-border md:block" aria-hidden />
            <div className="card w-full p-5">
              <div className="flex items-baseline justify-between">
                <h3 className="display text-xl">{sq.name}</h3>
                {sq.callsign ? <span className="font-mono text-sm text-accent">{sq.callsign}</span> : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {sq.chips.map((c, i) => (
                  <RoleChip key={i} chip={c} live={live} />
                ))}
              </div>
              {sq.teams.length > 0 ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {sq.teams.map((t) => (
                    <div key={t.name} className="rounded-sm border border-border bg-bg/60 p-3">
                      <p className="label-mono text-muted">{t.name}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {t.chips.map((c, i) => (
                          <RoleChip key={i} chip={c} live={live} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ElementCard({ element, accent }: { element: Element; accent?: boolean }) {
  return (
    <div className={`card w-full max-w-md p-5 ${accent ? "border-accent/50" : ""}`}>
      <h3 className="display text-center text-xl">{element.name}</h3>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {element.chips.map((c, i) => (
          <RoleChip key={i} chip={c} live />
        ))}
      </div>
    </div>
  );
}

function RoleChip({ chip, live }: { chip: Chip; live: boolean }) {
  const filled = live && chip.filled;
  const title = `${roleNames[chip.code] ?? chip.code}${live ? (chip.filled ? " (filled)" : " (open)") : ""}`;
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-xs ${
        filled
          ? "border-accent bg-accent/15 text-text"
          : chip.lead
            ? "border-accent/60 text-text"
            : "border-border text-muted"
      }`}
    >
      {chip.code}
    </span>
  );
}
