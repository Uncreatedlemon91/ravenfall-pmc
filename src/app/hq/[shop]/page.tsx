import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { RequireTier } from "@/app/admin/guard";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { RequestList } from "@/components/request-list";
import type { CurrentProfile } from "@/lib/auth";
import { getQueue, getStaff, isShop, shops, staffShops } from "@/lib/staff";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Staff queue" };

export default function QueuePage({ params, searchParams }: PageProps<"/hq/[shop]">) {
  return (
    <Suspense fallback={<BannerSkeleton />}>
      <RequireTier min="member" next="/hq">
        {(viewer) => <Queue params={params} searchParams={searchParams} viewer={viewer} />}
      </RequireTier>
    </Suspense>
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
  const banner = (children?: ReactNode) => (
    <PageBanner wallpaper={wallpaperNamed(shops[shop].art)} eyebrow={`${shops[shop].code} queue`} title={shops[shop].name} back={{ href: "/hq", label: "HQ" }}>
      {children}
    </PageBanner>
  );
  if (!staffShops(viewer, staff).includes(shop)) {
    return (
      <>
        {banner()}
        <div className="mx-auto max-w-4xl px-5 py-12">
          <p className="card p-6 text-muted">This queue is for {shops[shop].code} staff and platoon leadership.</p>
        </div>
      </>
    );
  }
  const rows = await getQueue(shop, view);
  const mine = rows.filter((r) => r.assignee?.id === viewer.id);
  const unclaimed = rows.filter((r) => !r.assignee);

  return (
    <>
      {banner(
        view === "open" ? (
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            {[
              { label: "Open", value: rows.length },
              { label: "Unclaimed", value: unclaimed.length },
              { label: "Yours", value: mine.length },
            ].map((x) => (
              <div key={x.label}>
                <dd className="font-display text-4xl font-bold leading-none">{x.value}</dd>
                <dt className="label-mono mt-2 text-muted">{x.label}</dt>
              </div>
            ))}
          </dl>
        ) : null,
      )}
      <div className="mx-auto max-w-4xl px-5 py-10">
        <nav aria-label="Queue view" className="flex gap-6 border-b border-border">
          {(["open", "closed"] as const).map((v) => (
            <Link
              key={v}
              href={v === "open" ? `/hq/${shop}` : `/hq/${shop}?view=closed`}
              aria-current={v === view ? "page" : undefined}
              className={`-mb-px border-b-2 pb-3 font-display text-sm uppercase tracking-[0.18em] ${v === view ? "border-accent text-text" : "border-transparent text-muted hover:text-text"}`}
            >
              {v === "open" ? "Open · oldest first" : "Recently closed"}
            </Link>
          ))}
        </nav>
        <div className="mt-4">
          {rows.length ? <RequestList rows={rows} showRequester /> : <p className="card p-6 text-muted">{view === "open" ? "Queue clear." : "Nothing closed yet."}</p>}
        </div>
      </div>
    </>
  );
}
