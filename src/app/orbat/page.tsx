import type { Metadata } from "next";
import { StructureChart, fromPreview } from "@/components/landing/structure";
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
          <dl className="flex gap-8 label-mono text-muted">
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
          <>
            <p className="card mb-10 border-warn/40 p-4 text-sm text-muted">
              Live assignments are unavailable right now. This is the standing structure every operation is built from.
            </p>
            <StructureChart data={fromPreview()} />
          </>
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
