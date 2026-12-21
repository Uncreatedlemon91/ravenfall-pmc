import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { allSlots, getOrbat } from "@/lib/roster";
import { listSquads } from "@/lib/squads";

export const metadata: Metadata = { title: "Squads" };

export default function SquadsPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="eyebrow">Platoon</p>
      <h1 className="display mt-3 text-4xl">Squads</h1>
      <div className="mt-8">
        <Suspense fallback={<div className="card h-60 animate-pulse" />}>
          <RequireTier min="member" next="/squads">
            {() => <List />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function List() {
  const orbat = await getOrbat();
  const squads = orbat ? listSquads(orbat) : [];
  if (squads.length === 0) return <p className="card p-6 text-muted">No squads in the ORBAT yet.</p>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {squads.map((s) => {
        const slots = allSlots(s);
        const filled = slots.filter((x) => x.holder).length;
        const lead = slots.find((x) => x.isLeader && x.holder)?.holder;
        return (
          <li key={s.id}>
            <Link href={`/squads/${s.id}`} className="card block p-5 transition hover:border-accent/60">
              <p className="font-mono text-xs text-accent">{s.callsign}</p>
              <p className="display mt-1 text-xl">{s.name}</p>
              <p className="mt-3 text-sm text-muted">
                <span className="font-mono text-text">{filled}/{slots.length}</span> slots filled
                {lead ? <> · led by {lead.rank_code} {lead.callsign ?? lead.discord_name}</> : null}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
