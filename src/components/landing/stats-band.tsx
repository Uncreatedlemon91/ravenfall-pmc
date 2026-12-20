import { getSiteStats } from "@/lib/stats";

/**
 * A full-bleed band of big numbers that breaks up the run of card sections.
 * Hidden when the database is unavailable rather than showing zeros.
 */
export async function StatsBand() {
  const stats = await getSiteStats();
  if (!stats || stats.slots === 0) return null;
  const items = [
    { value: stats.slots, label: "Slots in the platoon" },
    { value: stats.squads, label: stats.squads === 1 ? "Rifle squad" : "Rifle squads" },
    { value: stats.qualifications, label: "Qualifications to earn" },
    { value: stats.opsCompleted, label: stats.opsCompleted === 1 ? "Operation completed" : "Operations completed" },
  ];
  return (
    <section aria-label="Ravenfall in numbers" className="relative isolate overflow-hidden border-t border-border bg-surface/60">
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(240,122,26,0.12),transparent_45%),repeating-linear-gradient(135deg,transparent_0_22px,rgba(255,255,255,0.018)_22px_23px)]"
      />
      <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-y-10 px-5 py-14 lg:grid-cols-4">
        {items.map((i, n) => (
          <div key={i.label} className={`px-2 sm:px-6 ${n > 0 ? "lg:border-l lg:border-border" : ""}`}>
            <dd className="font-display text-6xl font-bold leading-none text-text sm:text-7xl">{i.value}</dd>
            <dt className="label-mono mt-3 text-muted">{i.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
