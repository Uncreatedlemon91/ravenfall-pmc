import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { allSlots, getOrbat } from "@/lib/roster";
import { listSquads } from "@/lib/squads";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Squads" };

export default function SquadsPage() {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(pageArt.squads)} eyebrow="Field · Platoon" title="Squads">
        <p className="text-lg text-muted">Each squad&apos;s roster, attendance and commendations.</p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={<div className="card h-60 animate-pulse" />}>
          <RequireTier min="member" next="/squads">
            {() => <List />}
          </RequireTier>
        </Suspense>
      </div>
    </>
  );
}

async function List() {
  const orbat = await getOrbat();
  const squads = orbat ? listSquads(orbat) : [];
  if (squads.length === 0) return <p className="card p-6 text-muted">No squads in the ORBAT yet.</p>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {squads.map((s, i) => {
        const slots = allSlots(s);
        const filled = slots.filter((x) => x.holder).length;
        const lead = slots.find((x) => x.isLeader && x.holder)?.holder;
        return (
          <li key={s.id}>
            <Link href={`/squads/${s.id}`} className="card group relative block overflow-hidden p-5 transition hover:border-accent/60">
              <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-500 group-hover:scale-x-100" />
              <p className="flex justify-between font-mono text-xs">
                <span className="text-accent">{s.callsign}</span>
                <span className="text-muted">{String(i + 1).padStart(2, "0")}</span>
              </p>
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
