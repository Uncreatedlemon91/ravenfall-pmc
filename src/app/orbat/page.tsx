import type { Metadata } from "next";
import { StructureChart, fromPreview } from "@/components/landing/structure";
import { OrbatChart } from "@/components/orbat/orbat-chart";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { getOrbat } from "@/lib/roster";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "ORBAT" };

export default async function OrbatPage() {
  const orbat = await getOrbat();
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.orbat)}
        eyebrow="Field · Order of battle"
        title="Ravenfall ORBAT"
        stats={
          orbat
            ? [
                { label: "Slots filled", value: <>{orbat.totals.filled}<span className="text-muted">/{orbat.totals.slots}</span></> },
                { label: "Members", value: orbat.totals.members },
              ]
            : undefined
        }
      >
        <p className="text-lg text-muted">The platoon as it stands: every slot, who holds it, and what&apos;s still open.</p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <div>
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
        <div className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-5 text-xs text-muted">
          <span className="label-mono">Key</span>
          <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-ok" /> Active</span>
          <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-warn" /> Leave of absence</span>
          <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-muted" /> Reserve</span>
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-[2px] border border-dashed border-muted/60" /> Vacant</span>
          <span className="flex items-center gap-2"><span className="font-mono text-[11px] text-accent">SL</span> Leader slot</span>
        </div>
      </div>
    </>
  );
}
