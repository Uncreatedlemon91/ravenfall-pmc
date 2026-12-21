import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { RequestList } from "@/components/request-list";
import type { CurrentProfile } from "@/lib/auth";
import { getQueue, getStaff, isShop, shops, staffShops } from "@/lib/staff";

export const metadata: Metadata = { title: "Staff queue" };

export default function QueuePage({ params, searchParams }: PageProps<"/hq/[shop]">) {
  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      <Link href="/hq" className="label-mono text-muted hover:text-text">← HQ</Link>
      <div className="mt-6">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/hq">
            {(viewer) => <Queue params={params} searchParams={searchParams} viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function Queue({
  params,
  searchParams,
  viewer,
}: Pick<PageProps<"/hq/[shop]">, "params" | "searchParams"> & { viewer: CurrentProfile }) {
  const [{ shop }, { view: rawView }] = await Promise.all([params, searchParams]);
  if (!isShop(shop)) notFound();
  const view = rawView === "closed" ? "closed" : "open";
  const staff = await getStaff();
  if (!staffShops(viewer, staff).includes(shop)) {
    return <p className="card p-6 text-muted">This queue is for {shops[shop].code} staff and platoon leadership.</p>;
  }
  const rows = await getQueue(shop, view);
  const mine = rows.filter((r) => r.assignee?.id === viewer.id);
  const unclaimed = rows.filter((r) => !r.assignee);

  return (
    <>
      <p className="eyebrow">{shops[shop].code} queue</p>
      <h1 className="display mt-3 text-4xl">{shops[shop].name}</h1>
      <nav aria-label="Queue view" className="mt-6 flex gap-2">
        {(["open", "closed"] as const).map((v) => (
          <Link key={v} href={v === "open" ? `/hq/${shop}` : `/hq/${shop}?view=closed`} aria-current={v === view ? "page" : undefined}
            className={`rounded-sm border px-3 py-1.5 text-sm ${v === view ? "border-accent text-text" : "border-border text-muted hover:text-text"}`}>
            {v === "open" ? "Open" : "Recently closed"}
          </Link>
        ))}
      </nav>
      {view === "open" ? (
        <p className="mt-4 text-sm text-muted">
          {rows.length} open · {unclaimed.length} unclaimed · {mine.length} yours. Oldest first.
        </p>
      ) : null}
      <div className="mt-4">
        {rows.length ? <RequestList rows={rows} showRequester /> : <p className="card p-6 text-muted">{view === "open" ? "Queue clear." : "Nothing closed yet."}</p>}
      </div>
    </>
  );
}
