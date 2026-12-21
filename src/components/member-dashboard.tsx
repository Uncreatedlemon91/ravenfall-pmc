import Link from "next/link";
import { Countdown } from "@/components/countdown";
import { CoverImage } from "@/components/cover-image";
import { LocalTime } from "@/components/local-time";
import type { CurrentProfile } from "@/lib/auth";
import { listOps, signupOpen } from "@/lib/ops";
import type { MemberRecord } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { coverFor } from "@/lib/wallpapers";

type Rank = { id: number; code: string; name: string; sort_order: number };

/**
 * The top of /me for members: the next op and their place in it, attendance
 * at a glance, and what stands between them and their next rank.
 */
export async function MemberDashboard({
  record,
  viewer,
  ranks,
}: {
  record: MemberRecord;
  viewer: CurrentProfile;
  ranks: Rank[];
}) {
  const supabase = await createClient();
  const [{ ops, now }, requirements] = await Promise.all([
    listOps(),
    supabase
      ? supabase.from("rank_requirements").select("rank_id, qualification:qualifications(code, name)")
      : Promise.resolve({ data: [] }),
  ]);

  const upcoming = ops.filter((o) => o.status === "published" && new Date(o.starts_at).getTime() > now);
  const nextOp = upcoming[0];
  const mySlot = nextOp?.slots.find((s) => s.member_id === viewer.id);
  const signedUpFor = upcoming.filter((o) => o.slots.some((s) => s.member_id === viewer.id)).length;

  const nextRank = ranks
    .filter((r) => r.sort_order > (record.rank?.sort_order ?? -Infinity))
    .sort((a, b) => a.sort_order - b.sort_order)[0];
  const held = new Set(record.quals.filter((q) => q.status === "approved").map((q) => q.qualification.code));
  const needed = ((requirements.data ?? []) as unknown as { rank_id: number; qualification: { code: string; name: string } }[])
    .filter((r) => nextRank && r.rank_id === nextRank.id)
    .map((r) => r.qualification);
  const inTraining = record.quals.filter((q) => q.status === "proposed");
  const pending = [
    ...record.promotions.filter((p) => p.status === "proposed").map((p) => `Promotion to ${p.to_rank?.code ?? "?"}`),
    ...record.awards.filter((a) => a.status === "proposed").map((a) => a.award.name),
    ...inTraining.map((q) => q.qualification.code),
  ];
  const stats = record.attendance?.stats;
  const rate = stats && stats.counted_30 ? Math.round((stats.attended_30 / stats.counted_30) * 100) : null;

  return (
    <section aria-label="Dashboard" className="grid gap-4 lg:grid-cols-[1.4fr_1fr_1fr]">
      <div className="card relative isolate overflow-hidden p-6">
        {nextOp && coverFor(nextOp) ? (
          <>
            <CoverImage wallpaper={coverFor(nextOp)!} sizes="(min-width: 1024px) 480px, 100vw" className="-z-20 opacity-30" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-r from-surface via-surface/85 to-surface/40" aria-hidden />
          </>
        ) : null}
        <span className="absolute inset-y-0 left-0 w-1 bg-accent" aria-hidden />
        <p className="eyebrow">Next operation</p>
        {nextOp ? (
          <>
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <Link href={`/ops/${nextOp.id}`} className="display text-2xl hover:text-accent-hover">
                {nextOp.name}
              </Link>
              <Countdown iso={nextOp.starts_at} durationMin={nextOp.duration_min} fallback="" className="font-mono text-sm text-accent" />
            </div>
            <p className="mt-1 font-mono text-sm text-muted">
              <LocalTime iso={nextOp.starts_at} />
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              {mySlot ? (
                <p className="text-sm">
                  <span className="text-ok">You&apos;re in.</span> {mySlot.unit_label} · <span className="font-mono text-accent">{mySlot.role.code}</span>
                </p>
              ) : (
                <p className="text-sm text-muted">
                  {signupOpen(nextOp, now) ? "You haven't claimed a slot yet." : "Sign-up has closed."}
                </p>
              )}
              <Link href={`/ops/${nextOp.id}`} className={mySlot || !signupOpen(nextOp, now) ? "btn-ghost px-4 py-2" : "btn-primary px-4 py-2"}>
                {mySlot ? "View op" : signupOpen(nextOp, now) ? "Claim a slot" : "View op"}
              </Link>
            </div>
            {upcoming.length > 1 ? (
              <p className="mt-3 text-xs text-muted">
                Signed up for {signedUpFor} of {upcoming.length} upcoming ops ·{" "}
                <Link href="/ops" className="text-accent hover:text-accent-hover">All ops</Link>
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-3 text-muted">No operations scheduled. You&apos;ll see the next one here as soon as it&apos;s published.</p>
        )}
      </div>

      <div className="card p-6">
        <p className="eyebrow">Attendance</p>
        {stats ? (
          <dl className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <dd className="font-display text-5xl font-bold leading-none">{stats.streak}</dd>
              <dt className="label-mono mt-2 text-muted">Op streak</dt>
            </div>
            <div>
              <dd className={`font-display text-5xl font-bold leading-none ${rate === null ? "text-muted" : rate < 50 ? "text-warn" : ""}`}>
                {rate === null ? "—" : `${rate}%`}
              </dd>
              <dt className="label-mono mt-2 text-muted">Last 30 days</dt>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-muted">Your record starts with your first completed op.</p>
        )}
      </div>

      <div className="card p-6">
        <p className="eyebrow">Progression</p>
        {nextRank ? (
          <div className="mt-3">
            <p className="text-sm text-muted">
              Next rank: <span className="font-mono text-text">{nextRank.code}</span> {nextRank.name}
            </p>
            {needed.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {needed.map((q) => (
                  <li
                    key={q.code}
                    title={q.name}
                    className={`rounded-sm border px-2 py-0.5 font-mono text-xs ${held.has(q.code) ? "border-ok/60 text-ok" : "border-border text-muted"}`}
                  >
                    {held.has(q.code) ? "✓ " : ""}
                    {q.code}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted">No qualifications required. Leadership promotes on merit.</p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">Top of the ladder.</p>
        )}
        {pending.length > 0 ? (
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted">
            Pending sign-off: <span className="text-text">{pending.join(", ")}</span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
