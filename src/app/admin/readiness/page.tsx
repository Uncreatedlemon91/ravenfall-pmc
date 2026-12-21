import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { proposePromotion } from "@/app/members/actions";
import { ActionForm } from "@/components/action-form";
import { RankInsignia } from "@/components/insignia";
import { ConsoleBar, SectionHeading } from "@/components/section-heading";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "Readiness" };

export default function ReadinessPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-scan" />}>
      <RequireTier min="leader" next="/admin/readiness">
        {(viewer) => <Readiness viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

type Candidate = {
  member_id: string;
  callsign: string | null;
  discord_name: string;
  status: string;
  rank_code: string | null;
  next_rank_id: number;
  next_rank_code: string;
  next_rank_name: string;
  missing: string[];
  days_in_rank: number;
  ops_total: number;
  ops_in_rank: number;
  pending: boolean;
};
type Coverage = { id: number; code: string; name: string; holders: number; slots_needing: number; holders_lacking: number; courses: number };

async function Readiness({ viewer }: { viewer: CurrentProfile }) {
  const supabase = (await createClient())!;
  const [cands, cover] = await Promise.all([supabase.rpc("promotion_candidates"), supabase.rpc("qual_coverage")]);
  if (cands.error || cover.error) return <p className="text-accent-hover">Could not load readiness: {(cands.error ?? cover.error)!.message}</p>;
  const all = (cands.data ?? []) as Candidate[];
  // Ready first (nothing missing, most ops since their last promotion), then
  // those closest to it.
  const rows = [...all].sort(
    (a, b) => Number(a.pending) - Number(b.pending) || a.missing.length - b.missing.length || b.ops_in_rank - a.ops_in_rank || b.days_in_rank - a.days_in_rank,
  );
  const ready = rows.filter((r) => r.missing.length === 0 && !r.pending);
  const coverage = (cover.data ?? []) as Coverage[];
  const short = coverage.filter((c) => c.slots_needing > c.holders || c.holders_lacking > 0);
  const isAdmin = hasTier(viewer, "admin");

  return (
    <div className="space-y-12">
      <ConsoleBar>
        Time in rank counts from the last approved promotion (or joining). Ops are completed ops marked present or late. A leader&apos;s
        proposal goes to Approvals for an admin to sign off.
      </ConsoleBar>

      <dl className="grid grid-cols-2 gap-x-6 border-y border-border sm:flex sm:flex-wrap sm:gap-x-0">
        {[
          { label: "Ready for next rank", value: ready.length, tone: "text-accent" },
          { label: "Proposed", value: rows.filter((r) => r.pending).length, tone: "" },
          { label: "Qualifications short", value: short.length, tone: "text-warn" },
        ].map((x, i) => (
          <div key={x.label} className={`py-3 sm:pr-8 ${i ? "sm:border-l sm:border-border sm:pl-6" : ""}`}>
            <dt className="label-mono text-muted">{x.label}</dt>
            <dd className={`mt-1 font-display text-2xl font-semibold leading-none ${x.value ? x.tone : ""}`}>{x.value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="board" className="space-y-5">
        <SectionHeading id="board" n={1}>Promotion board</SectionHeading>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">No members below the top rank.</p>
        ) : (
          <div className="overflow-x-auto rounded-sm border border-border">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="label-mono border-b border-border text-left text-muted">
                <tr>
                  <th className="px-4 py-3 font-normal">Member</th>
                  <th className="px-4 py-3 font-normal">Next rank</th>
                  <th className="px-4 py-3 font-normal">Still needs</th>
                  <th className="px-4 py-3 text-right font-normal">In rank</th>
                  <th className="px-4 py-3 text-right font-normal">Ops in rank</th>
                  <th className="px-4 py-3 text-right font-normal">Ops total</th>
                  <th className="px-4 py-3"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((r) => (
                  <tr key={r.member_id} className={r.missing.length === 0 && !r.pending ? "bg-accent/5" : ""}>
                    <td className="px-4 py-3">
                      <Link href={`/members/${r.member_id}`} className="flex items-center gap-2 hover:text-accent-hover">
                        {r.rank_code ? <RankInsignia code={r.rank_code} size={16} className="text-muted" /> : null}
                        <span className="font-mono text-xs text-muted">{r.rank_code ?? "—"}</span>
                        {r.callsign ?? r.discord_name}
                        {r.status === "loa" ? <span className="label-mono text-muted">LOA</span> : null}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-accent">{r.next_rank_code}</span> <span className="text-muted">{r.next_rank_name}</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {r.missing.length ? <span className="text-muted">{r.missing.join(" · ")}</span> : <span className="text-ok">Nothing</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{r.days_in_rank}d</td>
                    <td className="px-4 py-3 text-right font-mono">{r.ops_in_rank}</td>
                    <td className="px-4 py-3 text-right font-mono text-muted">{r.ops_total}</td>
                    <td className="px-4 py-3 text-right">
                      {r.pending ? (
                        <Link href="/admin/approvals" className="label-mono text-warn hover:text-text">Proposed</Link>
                      ) : r.missing.length === 0 ? (
                        <ActionForm
                          action={proposePromotion}
                          submitLabel={isAdmin ? `Promote to ${r.next_rank_code}` : `Propose ${r.next_rank_code}`}
                          buttonClassName="btn-ghost whitespace-nowrap px-3 py-1.5 text-xs"
                          confirmMessage={`${isAdmin ? "Promote" : "Propose"} ${r.callsign ?? r.discord_name} to ${r.next_rank_name}?`}
                          className="!space-y-0"
                          toast
                        >
                          <input type="hidden" name="member_id" value={r.member_id} />
                          <input type="hidden" name="rank_id" value={r.next_rank_id} />
                        </ActionForm>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="coverage" className="space-y-5">
        <SectionHeading
          id="coverage"
          n={2}
          aside={<Link href="/ops/new/training" className="text-sm text-accent hover:text-accent-hover">Schedule training →</Link>}
        >
          Qualification coverage
        </SectionHeading>
        <p className="max-w-3xl text-sm text-muted">
          Holders are active and on-leave members with the qualification. Slots are standing ORBAT slots that require it; &ldquo;held
          without&rdquo; means someone is in such a slot without it.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {coverage.map((c) => {
            const gap = Math.max(0, c.slots_needing - c.holders);
            const pct = c.slots_needing ? Math.min(100, (c.holders / c.slots_needing) * 100) : 100;
            return (
              <div data-reveal key={c.id} className={`rounded-sm border bg-surface/40 p-4 ${gap || c.holders_lacking ? "border-warn/50" : "border-border"}`}>
                <p className="flex items-baseline justify-between gap-2">
                  <span>
                    <span className="font-mono text-accent">{c.code}</span> <span className="text-sm">{c.name}</span>
                  </span>
                  <span className="font-display text-2xl font-bold">
                    {c.holders}
                    <span className="text-base text-muted">/{c.slots_needing}</span>
                  </span>
                </p>
                <div className="mt-2 h-0.5 bg-surface-2" aria-hidden>
                  <div data-fill className={`h-0.5 ${!c.slots_needing ? "bg-muted/40" : gap ? "bg-warn" : "bg-accent"}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {gap ? <span className="text-warn">{gap} short · </span> : null}
                  {c.holders_lacking ? <span className="text-warn">{c.holders_lacking} held without · </span> : null}
                  {!c.slots_needing ? "No standing slot needs it · " : null}
                  {c.courses ? `${c.courses} course${c.courses === 1 ? "" : "s"} scheduled` : "No course scheduled"}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
