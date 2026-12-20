import { orbatPreview, roleNames, type PreviewElement } from "@/content/orbat";
import { Section } from "./section";

export function Structure() {
  const { hq, squads } = orbatPreview;
  return (
    <Section
      id="structure"
      eyebrow="Order of battle"
      title="Structure"
      intro="We field as a Bellum Ranger platoon: headquarters, rifle squads of nine and fireteams of four. Each kit is a qualification you earn."
    >
      <div className="flex flex-col items-center">
        <ElementCard element={hq} accent />
        <div className="h-8 w-px bg-border" aria-hidden />
        <div className="relative grid w-full gap-6 pt-8 md:grid-cols-2">
          <div className="absolute left-1/4 right-1/4 top-0 hidden h-px bg-border md:block" aria-hidden />
          {squads.map((sq) => (
            <div key={sq.callsign} className="relative flex flex-col items-center">
              <div className="absolute -top-8 hidden h-8 w-px bg-border md:block" aria-hidden />
              <div className="card w-full p-5">
                <div className="flex items-baseline justify-between">
                  <h3 className="display text-xl">{sq.name}</h3>
                  <span className="font-mono text-sm text-accent">{sq.callsign}</span>
                </div>
                <div className="mt-3">
                  <RoleChip code={sq.leader} lead />
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {sq.teams.map((t) => (
                    <div key={t.name} className="rounded-sm border border-border bg-bg/60 p-3">
                      <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">{t.name}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {t.roles.map((r, i) => (
                          <RoleChip key={`${r}-${i}`} code={r} lead={r === "FTL"} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-sm text-muted">
          Room to grow: Weapons Squad, Ranger Reconnaissance, mortar and sniper teams.
        </p>
      </div>
    </Section>
  );
}

function ElementCard({ element, accent }: { element: PreviewElement; accent?: boolean }) {
  return (
    <div className={`card w-full max-w-md p-5 ${accent ? "border-accent/50" : ""}`}>
      <h3 className="display text-center text-xl">{element.name}</h3>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {element.roles.map((r) => (
          <RoleChip key={r} code={r} lead={r === "PL" || r === "PSG"} />
        ))}
      </div>
    </div>
  );
}

function RoleChip({ code, lead }: { code: string; lead?: boolean }) {
  return (
    <span
      title={roleNames[code] ?? code}
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-xs ${
        lead ? "border-accent/60 text-text" : "border-border text-muted"
      }`}
    >
      {code}
    </span>
  );
}
