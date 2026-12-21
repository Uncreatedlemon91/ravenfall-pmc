import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Countdown } from "@/components/countdown";
import { LocalDateTile, LocalTime } from "@/components/local-time";
import { CoverImage } from "@/components/cover-image";
import { PageBanner } from "@/components/page-banner";
import { SectionHeading } from "@/components/section-heading";
import { pageArt } from "@/content/nav";
import { OpStatusBadge } from "@/components/ops/op-status";
import { getCurrentProfile, hasTier, type CurrentProfile } from "@/lib/auth";
import { getUpcomingOps, listOps, signupOpen, type OpSummary } from "@/lib/ops";
import { coverFor, wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Operations" };

export default function OpsPage() {
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.ops)}
        eyebrow="Field · Deployments"
        title="Operations"
        aside={
          <Suspense fallback={null}>
            <LeaderActions />
          </Suspense>
        }
        stats={[
          { label: "Next op", value: <Suspense fallback="—"><NextOpStat /></Suspense> },
          { label: "On the schedule", value: <Suspense fallback="—"><ScheduledStat /></Suspense> },
          { label: "Open slots", value: <Suspense fallback="—"><OpenSlotsStat /></Suspense> },
        ]}
      >
        <p className="text-lg text-muted">
          Members sign up for a slot ahead of time; slots that need training are locked until you&apos;re qualified. Times are shown in your time zone.
        </p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={<div className="card h-64 animate-pulse" />}>
          <Ops />
        </Suspense>
      </div>
    </>
  );
}

async function LeaderActions() {
  if (!hasTier(await getCurrentProfile(), "leader")) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Link href="/ops/new/training" className="btn-ghost bg-bg/60 px-5 py-2.5">New training</Link>
      <Link href="/ops/new" className="btn-primary px-5 py-2.5">New operation</Link>
    </div>
  );
}

// Banner figures come from the public schedule (published ops only).
async function NextOpStat() {
  const [next] = await getUpcomingOps(1);
  return next ? <Countdown iso={next.starts_at} durationMin={next.duration_min} /> : "None set";
}

async function ScheduledStat() {
  return (await getUpcomingOps(50)).length;
}

async function OpenSlotsStat() {
  const ops = await getUpcomingOps(50);
  return ops.reduce((n, o) => n + o.slots_open, 0);
}

async function Ops() {
  const viewer = await getCurrentProfile();
  return hasTier(viewer, "member") ? <MemberOps viewer={viewer!} /> : <PublicOps signedIn={!!viewer} />;
}

async function PublicOps({ signedIn }: { signedIn: boolean }) {
  const ops = await getUpcomingOps(10);
  return (
    <div className="space-y-6">
      <SectionHeading n={1} aside={<span className="label-mono text-muted">{ops.length} scheduled</span>}>
        Upcoming
      </SectionHeading>
      {ops.length === 0 ? (
        <Empty>No operations posted yet. The next one will appear here when leadership publishes it.</Empty>
      ) : (
        <ol className="space-y-3">
          {ops.map((op) => (
            <li key={op.id}>
              <OpCard
                op={op}
                filled={op.slots_total - op.slots_open}
                total={op.slots_total}
                countdown
                end={
                  <a href={`/ops/${op.id}/calendar`} download className="label-mono text-muted hover:text-text">
                    Add to calendar
                  </a>
                }
              />
            </li>
          ))}
        </ol>
      )}
      <p className="border-t border-border pt-5 text-sm text-muted">
        Slot sign-up is for members.{" "}
        {signedIn ? (
          <Link href="/apply" className="text-accent hover:text-accent-hover">Apply to join</Link>
        ) : (
          <>
            <Link href="/login?next=/ops" className="text-accent hover:text-accent-hover">Sign in</Link> or{" "}
            <Link href="/apply" className="text-accent hover:text-accent-hover">apply to join</Link>
          </>
        )}
        .
      </p>
    </div>
  );
}

async function MemberOps({ viewer }: { viewer: CurrentProfile }) {
  const { ops, now } = await listOps();
  const ended = (o: OpSummary) => new Date(o.starts_at).getTime() + o.duration_min * 60_000 < now;
  const upcoming = ops.filter((o) => !ended(o) && o.status !== "completed");
  const past = ops.filter((o) => ended(o) || o.status === "completed").reverse();
  const [next, ...later] = upcoming;

  return (
    <div className="space-y-12">
      <section aria-labelledby="upcoming" className="space-y-5">
        <SectionHeading id="upcoming" n={1} aside={<span className="label-mono text-muted">{upcoming.length} scheduled</span>}>
          Upcoming
        </SectionHeading>
        {next ? (
          <>
            <NextUp op={next} viewerId={viewer.id} now={now} />
            {later.length > 0 ? (
              <ol className="space-y-3">
                {later.map((o) => (
                  <li key={o.id}>
                    <MemberOpCard op={o} viewerId={viewer.id} now={now} />
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        ) : (
          <Empty>No upcoming operations. {hasTier(viewer, "leader") ? "Create one to get started." : "Check back soon."}</Empty>
        )}
      </section>

      {past.length > 0 ? (
        <section aria-labelledby="past" className="space-y-5">
          <SectionHeading id="past" n={2} aside={<span className="label-mono text-muted">{past.length} on record</span>}>
            Past operations
          </SectionHeading>
          <details className="group/past">
            <summary className="label-mono cursor-pointer list-none text-muted hover:text-text">
              <span className="group-open/past:hidden">Show the archive →</span>
              <span className="hidden group-open/past:inline">Hide the archive</span>
            </summary>
            <ol className="mt-4 space-y-3">
              {past.map((o) => (
                <li key={o.id}>
                  <MemberOpCard op={o} viewerId={viewer.id} now={now} />
                </li>
              ))}
            </ol>
          </details>
        </section>
      ) : null}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-sm border border-dashed border-border p-8 text-muted">{children}</p>;
}

function Badges({ op, now }: { op: OpSummary; now: number }) {
  return (
    <>
      {op.kind === "training" ? (
        <span className="rounded-sm border border-ok/50 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-ok">Training</span>
      ) : null}
      <OpStatusBadge status={op.status} closed={!signupOpen(op, now)} />
    </>
  );
}

function You({ op, viewerId }: { op: OpSummary; viewerId: string }) {
  const mine = op.slots.find((s) => s.member_id === viewerId);
  return mine ? (
    <span className="font-mono text-xs text-ok">You: {mine.unit_label} {mine.role.code}</span>
  ) : (
    <span className="font-mono text-xs text-muted">Not signed up</span>
  );
}

const upcomingPublished = (op: OpSummary, now: number) => op.status === "published" && new Date(op.starts_at).getTime() > now;

function MemberOpCard({ op, viewerId, now }: { op: OpSummary; viewerId: string; now: number }) {
  return (
    <OpCard
      op={op}
      href={`/ops/${op.id}`}
      filled={op.slots.filter((s) => s.member_id).length}
      total={op.slots.length}
      countdown={upcomingPublished(op, now)}
      badges={<Badges op={op} now={now} />}
      end={<You op={op} viewerId={viewerId} />}
      dim={op.status === "cancelled"}
    />
  );
}

/** The next op on the schedule, large, with its cover. */
function NextUp({ op, viewerId, now }: { op: OpSummary; viewerId: string; now: number }) {
  const cover = coverFor(op);
  const filled = op.slots.filter((s) => s.member_id).length;
  return (
    <Link
      href={`/ops/${op.id}`}
      className="group relative grid overflow-hidden rounded-sm border border-accent/40 bg-surface/50 transition-colors hover:border-accent md:grid-cols-[1.2fr_1fr]"
    >
      <span className="absolute inset-y-0 left-0 z-10 w-0.5 bg-accent" aria-hidden />
      <div className="relative aspect-video bg-surface-2 md:aspect-auto md:min-h-64" aria-hidden>
        {cover ? <CoverImage wallpaper={cover} sizes="(min-width: 768px) 640px, 100vw" /> : null}
        <div className="absolute inset-0 bg-gradient-to-t from-bg/80 to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-bg/60" />
        <span className="label-mono absolute bottom-4 left-5 text-text">Next up</span>
      </div>
      <div className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badges op={op} now={now} />
        </div>
        <div>
          <p className="display text-3xl transition-colors group-hover:text-accent-hover sm:text-4xl">{op.name}</p>
          <p className="mt-2 flex flex-wrap gap-x-3 font-mono text-sm">
            <LocalTime iso={op.starts_at} />
            {upcomingPublished(op, now) ? <Countdown iso={op.starts_at} durationMin={op.duration_min} fallback="" className="text-accent" /> : null}
          </p>
          {op.map || op.game_mode ? <p className="mt-1 text-sm text-muted">{[op.map, op.game_mode].filter(Boolean).join(" · ")}</p> : null}
        </div>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
          <You op={op} viewerId={viewerId} />
          <Fill filled={filled} total={op.slots.length} />
        </div>
        <span className="label-mono text-accent">Open the briefing →</span>
      </div>
    </Link>
  );
}

type CardOp = Pick<OpSummary, "id" | "name" | "starts_at" | "duration_min" | "map" | "game_mode" | "cover_image">;

/** One op on the schedule: date leaf, cover, name and time, fill, and the viewer's place. */
function OpCard({
  op,
  href,
  filled,
  total,
  countdown,
  badges,
  end,
  dim = false,
}: {
  op: CardOp;
  href?: string;
  filled: number;
  total: number;
  countdown: boolean;
  badges?: ReactNode;
  end?: ReactNode;
  dim?: boolean;
}) {
  const inner = (
    <>
      <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-500 group-hover:scale-x-100" />
      <LocalDateTile iso={op.starts_at} className="w-12 shrink-0 border-r border-border pr-4" />
      <OpThumb op={op} />
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          {href ? <p className="display text-xl transition-colors group-hover:text-accent-hover">{op.name}</p> : <p className="display text-xl">{op.name}</p>}
          {badges}
        </div>
        <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-sm">
          <LocalTime iso={op.starts_at} />
          {countdown ? <Countdown iso={op.starts_at} durationMin={op.duration_min} fallback="" className="text-accent" /> : null}
        </p>
        {op.map || op.game_mode ? <p className="mt-0.5 text-sm text-muted">{[op.map, op.game_mode].filter(Boolean).join(" · ")}</p> : null}
      </div>
      <div className="flex w-full items-end justify-between gap-4 sm:contents">
        <Fill filled={filled} total={total} />
        {end ? <div className="text-right sm:w-44">{end}</div> : null}
      </div>
    </>
  );
  const cls = `group relative flex flex-wrap items-center gap-x-5 gap-y-3 overflow-hidden rounded-sm border border-border bg-surface/40 p-4 transition-colors hover:border-muted/60 sm:flex-nowrap ${dim ? "opacity-60" : ""}`;
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function Fill({ filled, total }: { filled: number; total: number }) {
  const pct = total ? (filled / total) * 100 : 0;
  return (
    <div className="w-24 shrink-0 sm:text-right" title={`${filled} of ${total} slots filled`}>
      <p className="font-mono text-sm">
        {filled}
        <span className="text-muted">/{total}</span> <span className="text-xs text-muted">filled</span>
      </p>
      <div className="mt-1.5 h-0.5 bg-surface-2" aria-hidden>
        <div className="h-0.5 bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** A small cover image beside the date (hidden on phones). */
function OpThumb({ op }: { op: { id: number; cover_image: string | null } }) {
  const cover = coverFor(op);
  if (!cover) return null;
  return (
    <div className="relative hidden aspect-video w-32 shrink-0 overflow-hidden rounded-sm bg-surface-2 sm:block" aria-hidden>
      <CoverImage wallpaper={cover} sizes="128px" />
    </div>
  );
}
