import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { CoverImage } from "@/components/cover-image";
import { PageBanner } from "@/components/page-banner";
import { RequestList } from "@/components/request-list";
import type { CurrentProfile } from "@/lib/auth";
import {
  getMyRequests, getOpenCounts, getStaff, hqArt, kinds, kindsOf, openStatuses, personName, shopOrder, shops, staffShops,
} from "@/lib/staff";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "HQ" };

export default function HqPage() {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(hqArt)} eyebrow="Staff shops" title="HQ">
        <p className="text-lg text-muted">
          Personnel, training and communications in one place. Open a request with the right shop and follow it here.
        </p>
        <nav aria-label="Shops" className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
          {shopOrder.map((s, i) => (
            <a key={s} href={`#${s}`} className="group flex items-baseline gap-2 font-display text-sm uppercase tracking-[0.18em] text-muted hover:text-text">
              <span className="font-mono text-[11px] text-accent">0{i + 1}</span>
              {shops[s].code} {shops[s].name}
            </a>
          ))}
          <a href="#mine" className="group flex items-baseline gap-2 font-display text-sm uppercase tracking-[0.18em] text-muted hover:text-text">
            <span className="font-mono text-[11px] text-accent">04</span>
            Your requests
          </a>
        </nav>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={<div className="card h-96 animate-scan" />}>
          <RequireTier min="member" next="/hq">
            {(viewer) => <Hq viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </>
  );
}

async function Hq({ viewer }: { viewer: CurrentProfile }) {
  const [mine, staff, counts] = await Promise.all([getMyRequests(viewer.id), getStaff(), getOpenCounts()]);
  const works = staffShops(viewer, staff);
  const open = mine.filter((r) => openStatuses.includes(r.status));
  const closed = mine.filter((r) => !openStatuses.includes(r.status)).slice(0, 5);

  return (
    <div className="space-y-14">
      {works.length ? (
        <section aria-labelledby="queues" className="flex flex-wrap items-stretch border-y border-border">
          <h2 id="queues" className="label-mono flex items-center py-4 pr-6 text-muted">Your queues</h2>
          {works.map((s) => (
            <Link data-reveal key={s} href={`/hq/${s}`} className="group flex items-center gap-3 border-l border-border px-5 py-4 transition-colors hover:bg-surface/60">
              <span className="font-mono text-lg font-semibold text-accent">{shops[s].code}</span>
              <span className="font-display text-sm uppercase tracking-[0.15em]">{shops[s].name}</span>
              <span className={`rounded-sm px-1.5 font-mono text-xs ${counts[s] ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`} aria-label={`${counts[s]} open`}>
                {counts[s]}
              </span>
            </Link>
          ))}
          {viewer.tier === "admin" ? (
            <Link href="/hq/staff" className="ml-auto flex items-center border-l border-border px-5 py-4 font-display text-sm uppercase tracking-[0.15em] text-muted hover:text-text">
              Staff posts →
            </Link>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        {shopOrder.map((s, i) => {
          const people = staff.filter((x) => x.shop === s);
          const art = wallpaperNamed(shops[s].art, i);
          return (
            <section key={s} id={s} aria-labelledby={`shop-${s}`} className="card group flex scroll-mt-24 flex-col overflow-hidden">
              <div className="relative isolate h-40 overflow-hidden border-b border-border">
                {art ? <CoverImage wallpaper={art} className="-z-20 transition duration-700 group-hover:scale-105" /> : null}
                <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-surface via-surface/60 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="font-mono text-4xl font-semibold leading-none text-accent">{shops[s].code}</p>
                  <h2 id={`shop-${s}`} className="display mt-2 text-xl">{shops[s].name}</h2>
                </div>
              </div>
              <div className="flex flex-1 flex-col p-5 pt-4">
                <p className="text-sm text-muted">{shops[s].blurb}</p>
                <ul className="mt-4 flex-1 divide-y divide-border border-y border-border">
                  {kindsOf(s).map((k) => (
                    <li key={k}>
                      <Link href={`/hq/new/${k}`} className="group/item flex items-center justify-between py-2.5 text-sm hover:text-accent-hover">
                        {kinds[k].label}
                        <span className="text-muted transition group-hover/item:translate-x-0.5 group-hover/item:text-accent" aria-hidden>→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm">
                  <span className="label-mono mr-2 text-muted">Staff</span>
                  {people.length
                    ? people.map((p, n) => (
                        <span key={p.member.id}>
                          {n ? ", " : ""}
                          {personName(p.member)}
                          {p.title ? <span className="text-muted"> ({p.title})</span> : null}
                        </span>
                      ))
                    : <span className="text-muted">Platoon leadership</span>}
                </p>
              </div>
            </section>
          );
        })}
      </div>

      <section id="mine" aria-labelledby="mine-title" className="scroll-mt-24">
        <p className="eyebrow">Tracking</p>
        <h2 id="mine-title" className="display mt-2 text-3xl">Your requests</h2>
        {mine.length === 0 ? (
          <p className="mt-4 text-muted">Nothing yet. Pick a request above and the right shop picks it up.</p>
        ) : (
          <div className="mt-6 space-y-8">
            {open.length ? <RequestList rows={open} /> : <p className="text-muted">No open requests.</p>}
            {closed.length ? (
              <div>
                <p className="label-mono text-muted">Recently closed</p>
                <div className="mt-2"><RequestList rows={closed} /></div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
