import Link from "next/link";
import { Suspense } from "react";
import { Countdown } from "@/components/countdown";
import { CoverImage } from "@/components/cover-image";
import { LocalTime } from "@/components/local-time";
import { getUpcomingOps } from "@/lib/ops";
import { coverFor } from "@/lib/wallpapers";
import { Section } from "./section";

export function NextOps() {
  return (
    <Section
      id="ops"
      eyebrow="Deployments"
      title="Next operations"
      intro="Members claim their slot ahead of time. Times are shown in your time zone."
    >
      <Suspense fallback={<OpsSkeleton />}>
        <OpsList />
      </Suspense>
    </Section>
  );
}

async function OpsList() {
  const ops = await getUpcomingOps();
  if (ops.length === 0) {
    return (
      <div className="card flex flex-col items-start gap-2 p-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="display text-xl">No operations posted yet</p>
          <p className="mt-1 text-sm text-muted">
            The next contract will appear here as soon as leadership publishes it.
          </p>
        </div>
        <span className="label-mono text-muted">Standing by</span>
      </div>
    );
  }
  return (
    <>
      <ol className="grid gap-4 md:grid-cols-3">
        {ops.map((op, i) => {
          const cover = coverFor(op);
          return (
            <li key={op.id} className="card group relative overflow-hidden transition hover:border-accent/60">
              {i === 0 ? <span className="absolute inset-y-0 left-0 z-10 w-1 bg-accent" aria-hidden /> : null}
              {cover ? (
                <div className="relative aspect-[16/7] overflow-hidden bg-surface-2">
                  <CoverImage wallpaper={cover} className="transition duration-500 group-hover:scale-105" />
                  <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/20 to-transparent" aria-hidden />
                </div>
              ) : null}
              <div className="p-6 pt-3">
                <p className="label-mono flex items-center justify-between gap-3 text-accent">
                  {i === 0 ? "Next up" : `Op ${i + 1}`}
                  <Countdown iso={op.starts_at} durationMin={op.duration_min} fallback="" className="text-text" />
                </p>
                <h3 className="display mt-3 text-2xl">
                  <Link href={`/ops/${op.id}`} className="after:absolute after:inset-0">
                    {op.name}
                  </Link>
                </h3>
                <p className="mt-2 font-mono text-sm text-text">
                  <LocalTime iso={op.starts_at} />
                </p>
                <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
                  <div>
                    <dt className="text-muted">Duration</dt>
                    <dd>
                      {Math.floor(op.duration_min / 60)}h {String(op.duration_min % 60).padStart(2, "0")}m
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Open slots</dt>
                    <dd className="font-mono">
                      {op.slots_open}/{op.slots_total}
                    </dd>
                  </div>
                </dl>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-6">
        <Link href="/ops" className="label-mono text-muted hover:text-text">
          All operations →
        </Link>
      </p>
    </>
  );
}

function OpsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="card h-48 animate-pulse bg-surface-2/50" />
      ))}
    </div>
  );
}
