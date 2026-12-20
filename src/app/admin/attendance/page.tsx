import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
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
      <div>
        <h2 className="display text-2xl">Attendance</h2>
        <p className="mt-1 text-sm text-muted">
          Completed ops since each member joined. Excused ops and ops during logged leave don&apos;t count. Inactive: no
          ops attended in 30 days. At risk: under half.
        </p>
      </div>

      {waiting.length > 0 ? (
        <section className="card border-warn/50 p-4" aria-label="Ops waiting for attendance">
          <p className="text-sm text-warn">These ops have started but attendance isn&apos;t complete:</p>
          <ul className="mt-2 space-y-1 text-sm">
            {waiting.map((o) => (
              <li key={o.id}>
                <Link href={`/ops/${o.id}/attendance`} className="hover:text-accent-hover">{o.name}</Link>{" "}
                <span className="text-xs text-muted"><LocalTime iso={o.starts_at} dateOnly /></span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Member</th>
              <th className="px-4 py-3 font-medium">30 days</th>
              <th className="px-4 py-3 font-medium">90 days</th>
              <th className="px-4 py-3 font-medium">Streak</th>
              <th className="px-4 py-3 font-medium">Last attended</th>
              <th className="px-4 py-3 font-medium"><span className="sr-only">Flag</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map(({ m, s, flag }) => (
              <tr key={m.id}>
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
