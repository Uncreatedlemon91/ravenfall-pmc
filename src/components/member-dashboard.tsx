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
 * The dashboard's overview: the next op and the member's place in it, and
 * what stands between them and their next rank.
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
  const progress = needed.length ? needed.filter((q) => held.has(q.code)).length / needed.length : 1;

  return (
    <div className="grid gap-px overflow-hidden rounded-sm border border-border bg-border @2xl:grid-cols-[1.5fr_1fr]">
      <div className="relative isolate overflow-hidden bg-bg p-6">
        {nextOp && coverFor(nextOp) ? (
          <>
            <CoverImage wallpaper={coverFor(nextOp)!} sizes="(min-width: 1024px) 520px, 100vw" className="-z-20 opacity-35" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-r from-bg via-bg/85 to-bg/30" aria-hidden />
          </>
        ) : null}
        <p className="label-mono text-accent">Next operation</p>
        {nextOp ? (
          <>
            <Link href={`/ops/${nextOp.id}`} className="display mt-3 block text-3xl hover:text-accent-hover">
              {nextOp.name}
            </Link>
            <p className="mt-2 flex flex-wrap gap-x-4 font-mono text-sm">
              <span className="text-muted"><LocalTime iso={nextOp.starts_at} /></span>
              <Countdown iso={nextOp.starts_at} durationMin={nextOp.duration_min} fallback="" className="text-accent" />
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
              {mySlot ? (
                <p className="text-sm">
                  <span className="text-ok">You&apos;re in.</span> {mySlot.unit_label} · <span className="font-mono text-accent">{mySlot.role.code}</span>
                </p>
              ) : (
                <p className="text-sm text-muted">
                  {signupOpen(nextOp, now) ? "You haven't claimed a slot yet." : "Sign-up has closed."}
                </p>
              )}
              <Link href={`/ops/${nextOp.id}`} className={mySlot || !signupOpen(nextOp, now) ? "btn-ghost bg-bg/60 px-4 py-2" : "btn-primary px-4 py-2"}>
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

      <div className="bg-bg p-6">
        <p className="label-mono text-accent">Progression</p>
        {nextRank ? (
          <>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="text-sm text-muted">Next rank</span>
              <span className="font-mono text-accent">{nextRank.code}</span>
              <span className="display text-xl">{nextRank.name}</span>
            </p>
            {needed.length > 0 ? (
              <>
                <div className="mt-4 h-1 rounded-full bg-surface-2" aria-hidden>
                  <div className="h-1 rounded-full bg-accent" style={{ width: `${progress * 100}%` }} />
                </div>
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
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">No qualifications required. Leadership promotes on merit.</p>
            )}
            <Link href="/career" className="label-mono mt-4 inline-block text-accent hover:text-accent-hover">Career path →</Link>
          </>
        ) : (
          <p className="mt-3 text-sm text-muted">Top of the ladder.</p>
        )}
        {pending.length > 0 ? (
          <p className="mt-4 border-t border-border/70 pt-3 text-xs text-muted">
            Pending sign-off: <span className="text-text">{pending.join(", ")}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
