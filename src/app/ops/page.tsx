import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Countdown } from "@/components/countdown";
import { LocalTime } from "@/components/local-time";
import { CoverImage } from "@/components/cover-image";
import { OpStatusBadge } from "@/components/ops/op-status";
import { getCurrentProfile, hasTier, type CurrentProfile } from "@/lib/auth";
import { getUpcomingOps, listOps, signupOpen, type OpSummary } from "@/lib/ops";
import { coverFor } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Operations" };

export default function OpsPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <Suspense fallback={<Skeleton />}>
        <Ops />
      </Suspense>
    </div>
  );
}

function Skeleton() {
  return (
    <>
      <p className="eyebrow">Deployments</p>
      <h1 className="display mt-3 text-4xl sm:text-5xl">Operations</h1>
      <div className="card mt-10 h-64 animate-pulse" />
    </>
  );
}

async function Ops() {
  const viewer = await getCurrentProfile();
  const isLeader = hasTier(viewer, "leader");
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Deployments</p>
          <h1 className="display mt-3 text-4xl sm:text-5xl">Operations</h1>
          <p className="mt-3 max-w-2xl text-muted">
            Members sign up for a slot ahead of time; slots that need training are locked until you&apos;re qualified. Times are shown in your time zone.
          </p>
        </div>
        {isLeader ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/ops/new/training" className="btn-ghost px-5 py-2.5">New training</Link>
            <Link href="/ops/new" className="btn-primary px-5 py-2.5">New operation</Link>
          </div>
        ) : null}
      </div>
      <div className="mt-10">{hasTier(viewer, "member") ? <MemberOps viewer={viewer!} /> : <PublicOps signedIn={!!viewer} />}</div>
    </>
  );
}

async function PublicOps({ signedIn }: { signedIn: boolean }) {
  const ops = await getUpcomingOps(10);
  return (
    <div className="space-y-6">
      {ops.length === 0 ? (
        <p className="card p-8 text-muted">No operations posted yet. The next one will appear here when leadership publishes it.</p>
      ) : (
        <ol className="space-y-3">
          {ops.map((op) => (
            <li key={op.id} className="card flex flex-wrap items-center justify-between gap-4 p-5">
              <OpThumb op={op} />
              <div className="min-w-0 flex-1">
                <p className="display text-xl">{op.name}</p>
                <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-sm">
                  <LocalTime iso={op.starts_at} />
                  <Countdown iso={op.starts_at} durationMin={op.duration_min} fallback="" className="text-accent" />
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
                <p>
                  {[op.map, op.game_mode].filter(Boolean).map((x) => `${x} · `).join("")}<span className="font-mono">{op.slots_open}/{op.slots_total}</span> slots open
                </p>
                <a href={`/ops/${op.id}/calendar`} download className="hover:text-text">
                  Add to calendar
                </a>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="text-sm text-muted">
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

  return (
    <div className="space-y-10">
      {upcoming.length === 0 ? (
        <p className="card p-8 text-muted">No upcoming operations. {hasTier(viewer, "leader") ? "Create one to get started." : "Check back soon."}</p>
      ) : (
        <ol className="space-y-3">
          {upcoming.map((o) => (
            <OpRow key={o.id} op={o} viewerId={viewer.id} now={now} />
          ))}
        </ol>
      )}
      {past.length > 0 ? (
        <details>
          <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.18em] text-muted hover:text-text">
            Past operations ({past.length})
          </summary>
          <ol className="mt-4 space-y-3">
            {past.map((o) => (
              <OpRow key={o.id} op={o} viewerId={viewer.id} now={now} />
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}

function OpRow({ op, viewerId, now }: { op: OpSummary; viewerId: string; now: number }) {
  const filled = op.slots.filter((s) => s.member_id).length;
  const mine = op.slots.find((s) => s.member_id === viewerId);
  return (
    <li>
      <Link href={`/ops/${op.id}`} className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-5 transition hover:border-accent/60">
        <OpThumb op={op} />
        <div className="w-full sm:w-auto sm:min-w-56 sm:flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <p className="display text-xl">{op.name}</p>
            {op.kind === "training" ? (
              <span className="rounded-sm border border-ok/50 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-ok">Training</span>
            ) : null}
            <OpStatusBadge status={op.status} closed={!signupOpen(op, now)} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-sm">
            <LocalTime iso={op.starts_at} />
            {op.status === "published" && new Date(op.starts_at).getTime() > now ? (
              <Countdown iso={op.starts_at} durationMin={op.duration_min} fallback="" className="text-accent" />
            ) : null}
          </p>
        </div>
        <p className="text-sm text-muted">{[op.map, op.game_mode].filter(Boolean).join(" · ")}</p>
        <p className="text-sm sm:w-28">
          <span className="font-mono">{filled}/{op.slots.length}</span> <span className="text-muted">filled</span>
        </p>
        <p className="font-mono text-xs sm:w-44 sm:text-right">
          {mine ? <span className="text-ok">You: {mine.unit_label} {mine.role.code}</span> : <span className="text-muted">Not signed up</span>}
        </p>
      </Link>
    </li>
  );
}

/** A small cover image at the start of an op row (hidden on phones). */
function OpThumb({ op }: { op: { id: number; cover_image: string | null } }) {
  const cover = coverFor(op);
  if (!cover) return null;
  return (
    <div className="relative hidden aspect-video w-36 shrink-0 overflow-hidden rounded-sm bg-surface-2 sm:block" aria-hidden>
      <CoverImage wallpaper={cover} sizes="144px" />
    </div>
  );
}
