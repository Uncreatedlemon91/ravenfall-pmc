import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { RequestList } from "@/components/request-list";
import type { CurrentProfile } from "@/lib/auth";
import {
  getMyRequests, getOpenCounts, getStaff, kinds, kindsOf, openStatuses, personName, shopOrder, shops, staffShops,
} from "@/lib/staff";

export const metadata: Metadata = { title: "HQ" };

export default function HqPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="eyebrow">Staff shops</p>
      <h1 className="display mt-3 text-4xl">HQ</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Personnel, training and communications in one place. Open a request with the right shop and follow it here.
      </p>
      <div className="mt-10">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/hq">
            {(viewer) => <Hq viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function Hq({ viewer }: { viewer: CurrentProfile }) {
  const [mine, staff, counts] = await Promise.all([getMyRequests(viewer.id), getStaff(), getOpenCounts()]);
  const works = staffShops(viewer, staff);
  const open = mine.filter((r) => openStatuses.includes(r.status));
  const closed = mine.filter((r) => !openStatuses.includes(r.status)).slice(0, 5);

  return (
    <div className="space-y-12">
      {works.length ? (
        <section aria-labelledby="queues" className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
          <h2 id="queues" className="label-mono text-muted">Your queues</h2>
          {works.map((s) => (
            <Link key={s} href={`/hq/${s}`} className="flex items-center gap-2 text-sm hover:text-accent-hover">
              <span className="font-mono text-accent">{shops[s].code}</span> {shops[s].name}
              <span className={`rounded-sm px-1.5 font-mono text-xs ${counts[s] ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`}>{counts[s]}</span>
            </Link>
          ))}
          {viewer.tier === "admin" ? (
            <Link href="/hq/staff" className="ml-auto text-sm text-muted hover:text-text">Staff posts →</Link>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        {shopOrder.map((s) => {
          const people = staff.filter((x) => x.shop === s);
          return (
            <section key={s} aria-labelledby={`shop-${s}`} className="card flex flex-col p-6">
              <p className="font-mono text-3xl font-semibold text-accent">{shops[s].code}</p>
              <h2 id={`shop-${s}`} className="display mt-1 text-xl">{shops[s].name}</h2>
              <p className="mt-2 text-sm text-muted">{shops[s].blurb}</p>
              <ul className="mt-5 flex-1 divide-y divide-border border-y border-border">
                {kindsOf(s).map((k) => (
                  <li key={k}>
                    <Link href={`/hq/new/${k}`} className="group flex items-center justify-between py-2.5 text-sm hover:text-accent-hover">
                      {kinds[k].label}
                      <span className="text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden>→</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="label-mono mt-5 text-muted">Staff</p>
              <p className="mt-1 text-sm">
                {people.length
                  ? people.map((p, i) => (
                      <span key={p.member.id}>
                        {i ? ", " : ""}
                        {personName(p.member)}
                        {p.title ? <span className="text-muted"> ({p.title})</span> : null}
                      </span>
                    ))
                  : <span className="text-muted">Platoon leadership</span>}
              </p>
            </section>
          );
        })}
      </div>

      <section aria-labelledby="mine">
        <h2 id="mine" className="display text-2xl">Your requests</h2>
        {mine.length === 0 ? (
          <p className="mt-4 text-muted">Nothing yet. Pick a request above and the right shop picks it up.</p>
        ) : (
          <div className="mt-4 space-y-6">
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

      <nav aria-label="Around the unit" className="flex flex-wrap gap-3 border-t border-border pt-8">
        {[
          { href: "/members", label: "Members" },
          { href: "/squads", label: "Squads" },
          { href: "/handbook", label: "Handbook" },
          { href: "/media", label: "Media" },
          { href: "/career", label: "Career" },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="btn-ghost px-4 py-2">{l.label}</Link>
        ))}
      </nav>
    </div>
  );
}
