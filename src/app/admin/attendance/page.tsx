import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
import { ConsoleBar } from "@/components/section-heading";
import { listOps } from "@/lib/ops";
import { listMembers, type AttendanceStats, type MemberSummary } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "Attendance overview" };

export default function AttendanceOverviewPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <RequireTier min="leader" next="/admin/attendance">
        {() => <Overview />}
      </RequireTier>
    </Suspense>
  );
}

type Flag = "inactive" | "at-risk" | "loa" | "new" | null;

function flagFor(m: MemberSummary, s: AttendanceStats | undefined): Flag {
  if (m.status === "loa") return "loa";
  if (!s || s.counted_30 < 2) return s && s.counted_90 >= 2 && s.attended_90 === 0 ? "inactive" : "new";
  if (s.attended_30 === 0) return "inactive";
  if (s.attended_30 / s.counted_30 < 0.5) return "at-risk";
  return null;
}

const flagStyle: Record<Exclude<Flag, null>, [string, string]> = {
  inactive: ["Inactive", "border-accent/60 text-accent-hover"],
  "at-risk": ["At risk", "border-warn/60 text-warn"],
  loa: ["On leave", "border-border text-muted"],
  new: ["Too few ops", "border-border text-muted"],
};
const order: Record<string, number> = { inactive: 0, "at-risk": 1, null: 2, new: 3, loa: 4 };

const pct = (a: number, c: number) => (c ? Math.round((a / c) * 100) : null);

async function Overview() {
  const supabase = (await createClient())!;
  const [members, stats, { ops, now }] = await Promise.all([
    listMembers(),
    supabase.rpc("attendance_stats"),
    listOps(),
  ]);
  if (stats.error) return <p className="text-accent-hover">Could not load attendance: {stats.error.message}</p>;
  const byMember = new Map(((stats.data ?? []) as AttendanceStats[]).map((s) => [s.member_id, s]));
  const rows = members
    .filter((m) => m.status !== "discharged")
    .map((m) => ({ m, s: byMember.get(m.id), flag: flagFor(m, byMember.get(m.id)) }))
    .sort(
      (a, b) =>
        order[String(a.flag)] - order[String(b.flag)] ||
        (pct(a.s?.attended_30 ?? 0, a.s?.counted_30 ?? 0) ?? 101) - (pct(b.s?.attended_30 ?? 0, b.s?.counted_30 ?? 0) ?? 101),
    );
  const waiting = ops.filter((o) => o.status === "published" && new Date(o.starts_at).getTime() <= now);

  return (
    <div className="space-y-8">
      <ConsoleBar>
        Completed ops since each member joined. Excused ops and ops during logged leave don&apos;t count. Inactive: no
        ops attended in 30 days. At risk: under half.
      </ConsoleBar>

      <dl className="grid grid-cols-2 gap-x-6 border-y border-border sm:flex sm:flex-wrap sm:gap-x-0">
        {[
          { label: "Members", value: rows.length, tone: "" },
          { label: "Inactive", value: rows.filter((r) => r.flag === "inactive").length, tone: "text-accent-hover" },
          { label: "At risk", value: rows.filter((r) => r.flag === "at-risk").length, tone: "text-warn" },
          { label: "On leave", value: rows.filter((r) => r.flag === "loa").length, tone: "" },
          { label: "Sheets open", value: waiting.length, tone: waiting.length ? "text-warn" : "" },
        ].map((x, i) => (
          <div key={x.label} className={`py-3 sm:pr-8 ${i ? "sm:border-l sm:border-border sm:pl-6" : ""}`}>
            <dt className="label-mono text-muted">{x.label}</dt>
            <dd className={`mt-1 font-display text-2xl font-semibold leading-none ${x.value ? x.tone : ""}`}>{x.value}</dd>
          </div>
        ))}
      </dl>

      {waiting.length > 0 ? (
        <section className="rounded-sm border border-warn/40 bg-warn/5 p-4" aria-label="Ops waiting for attendance">
          <p className="label-mono text-warn">Attendance not taken</p>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {waiting.map((o) => (
              <li key={o.id}>
                <Link href={`/ops/${o.id}/attendance`} className="inline-flex items-center gap-2 rounded-sm border border-border bg-bg px-3 py-1.5 hover:border-accent/60">
                  {o.name}
                  <span className="text-xs text-muted"><LocalTime iso={o.starts_at} dateOnly /></span>
                  <span aria-hidden className="text-accent">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="overflow-x-auto rounded-sm border border-border">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-surface/70 text-left text-muted">
            <tr>
              <th className="label-mono whitespace-nowrap px-4 py-3 font-normal">Member</th>
              <th className="label-mono whitespace-nowrap px-4 py-3 font-normal">30 days</th>
              <th className="label-mono whitespace-nowrap px-4 py-3 font-normal">90 days</th>
              <th className="label-mono whitespace-nowrap px-4 py-3 font-normal">Streak</th>
              <th className="label-mono whitespace-nowrap px-4 py-3 font-normal">Last attended</th>
              <th className="label-mono whitespace-nowrap px-4 py-3 font-normal"><span className="sr-only">Flag</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map(({ m, s, flag }) => (
              <tr key={m.id} className="transition-colors hover:bg-surface/40">
                <td className="px-4 py-3">
                  <Link href={`/members/${m.id}`} className="flex items-center gap-2 hover:text-accent-hover">
                    <RankInsignia code={m.rank?.code ?? null} size={16} />
                    {m.rank?.code} {m.callsign ?? m.discord_name}
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono"><Rate a={s?.attended_30 ?? 0} c={s?.counted_30 ?? 0} /></td>
                <td className="px-4 py-3 font-mono"><Rate a={s?.attended_90 ?? 0} c={s?.counted_90 ?? 0} /></td>
                <td className="px-4 py-3 font-mono">{s?.streak ?? 0}</td>
                <td className="px-4 py-3 text-muted">
                  {s?.last_attended_at ? <LocalTime iso={s.last_attended_at} dateOnly /> : "Never"}
                </td>
                <td className="px-4 py-3 text-right">
                  {flag ? (
                    <span className={`inline-block rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider ${flagStyle[flag][1]}`}>
                      {flagStyle[flag][0]}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Rate({ a, c }: { a: number; c: number }) {
  const p = pct(a, c);
  return p === null ? <span className="text-muted">—</span> : <span>{p}% <span className="text-xs text-muted">({a}/{c})</span></span>;
}
