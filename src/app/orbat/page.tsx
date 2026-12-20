import type { Metadata } from "next";
import { OrbatChart } from "@/components/orbat/orbat-chart";
import { getOrbat } from "@/lib/roster";

export const metadata: Metadata = { title: "ORBAT" };

export default async function OrbatPage() {
  const orbat = await getOrbat();
  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <p className="eyebrow">Order of battle</p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-4xl sm:text-5xl">Ravenfall ORBAT</h1>
        {orbat ? (
          <dl className="flex gap-8 font-mono text-xs uppercase tracking-[0.2em] text-muted">
            <div>
              <dt>Slots filled</dt>
              <dd className="mt-1 text-lg text-text">
                {orbat.totals.filled}/{orbat.totals.slots}
              </dd>
            </div>
            <div>
              <dt>Members</dt>
              <dd className="mt-1 text-lg text-text">{orbat.totals.members}</dd>
            </div>
          </dl>
        ) : null}
      </div>
      <div className="mt-12">
        {orbat ? (
          <OrbatChart orbat={orbat} />
        ) : (
          <div className="card p-8 text-muted">The ORBAT appears here once the database is connected.</div>
        )}
      </div>
      <div className="mt-10 flex flex-wrap gap-6 text-xs text-muted">
        <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-ok" /> Active</span>
        <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-warn" /> Leave of absence</span>
        <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-muted" /> Reserve</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm border border-dashed border-border" /> Vacant</span>
      </div>
    </div>
  );
}
