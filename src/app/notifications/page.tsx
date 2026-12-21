import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { ActionForm } from "@/components/action-form";
import { LocalTime } from "@/components/local-time";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { SectionHeading } from "@/components/section-heading";
import { pageArt } from "@/content/nav";
import { arrivedWithin, describe, getNotices, type Notice } from "@/lib/notifications";
import { wallpaperNamed } from "@/lib/wallpapers";
import { markAllRead } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <Suspense fallback={<BannerSkeleton wide />}>
      <RequireTier min="guest" next="/notifications">
        {() => <Inbox />}
      </RequireTier>
    </Suspense>
  );
}

async function Inbox() {
  const notices = await getNotices(100);
  const unread = notices.filter((n) => !n.read_at);
  const earlier = notices.filter((n) => n.read_at);
  const thisWeek = arrivedWithin(notices, 7);

  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.notifications)}
        eyebrow="Unit · Inbox"
        title="Notifications"
        back={{ href: "/me", label: "Dashboard" }}
        stats={[
          { label: "Unread", value: unread.length },
          { label: "This week", value: thisWeek },
          { label: "Kept", value: "90 days" },
        ]}
      >
        <p className="text-lg text-muted">
          Promotions, slots, qualifications, awards, commendations and answers from HQ, as they happen. Open one to go straight to it.
        </p>
      </PageBanner>
      <div className="mx-auto max-w-6xl space-y-12 px-5 py-12">
        <section aria-labelledby="unread" className="space-y-5">
          <SectionHeading
            id="unread"
            n={1}
            aside={
              unread.length > 0 ? (
                <ActionForm action={markAllRead} submitLabel="Mark all as read" buttonClassName="btn-ghost px-4 py-2 text-xs" className="!space-y-0" toast />
              ) : null
            }
          >
            New
          </SectionHeading>
          {unread.length ? (
            <NoticeList notices={unread} />
          ) : (
            <p className="rounded-sm border border-dashed border-border p-8 text-muted">
              You&rsquo;re all caught up.{" "}
              {notices.length === 0 ? (
                <>
                  Changes to your record will show up here. Meanwhile, see{" "}
                  <Link href="/ops" className="text-accent hover:text-accent-hover">what&rsquo;s on the schedule</Link>.
                </>
              ) : null}
            </p>
          )}
        </section>

        {earlier.length > 0 ? (
          <section aria-labelledby="earlier" className="space-y-5">
            <SectionHeading id="earlier" n={2} aside={<span className="label-mono text-muted">{earlier.length} read</span>}>
              Earlier
            </SectionHeading>
            <NoticeList notices={earlier} />
          </section>
        ) : null}
      </div>
    </>
  );
}

const tone = {
  accent: "border-accent/50 text-accent",
  ok: "border-ok/50 text-ok",
  plain: "border-border text-muted",
} as const;

function NoticeList({ notices }: { notices: Notice[] }) {
  return (
    <ol className="divide-y divide-border/60 overflow-hidden rounded-sm border border-border bg-surface/40">
      {notices.map((n) => {
        const v = describe(n);
        const unread = !n.read_at;
        return (
          <li key={n.id}>
            {/* A plain link (no prefetch): opening marks the notice read. */}
            <a data-reveal
              href={`/notifications/open/${n.id}`}
              className={`group relative flex items-start gap-4 px-5 py-4 transition-colors hover:bg-surface-2/60 ${unread ? "" : "opacity-75 hover:opacity-100"}`}
            >
              {unread ? <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden /> : null}
              <span
                aria-hidden
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border bg-bg/60 font-mono text-[11px] font-semibold uppercase ${tone[v.tone]}`}
              >
                {v.tag.slice(0, 4)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className={`font-medium ${unread ? "text-text" : ""} group-hover:text-accent-hover`}>
                    {unread ? <span className="sr-only">New: </span> : null}
                    {v.title}
                  </span>
                  <span className="font-mono text-xs text-muted">
                    <LocalTime iso={n.created_at} withZone={false} />
                  </span>
                </span>
                {v.body ? <span className="mt-1 block text-sm text-muted">{v.body}</span> : null}
              </span>
              <span aria-hidden className="label-mono hidden self-center text-muted transition-colors group-hover:text-accent sm:block">
                Open →
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
