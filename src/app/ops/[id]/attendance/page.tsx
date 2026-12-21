import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { completeAttendance, markRemainingPresent, recordAttendance } from "@/app/ops/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { LocalTime } from "@/components/local-time";
import { AttendanceButtons } from "@/components/ops/attendance-buttons";
import { OpStatusBadge } from "@/components/ops/op-status";
import { getOp } from "@/lib/ops";
import { listMembers, type AttendanceState } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Attendance" };

export default function AttendancePage({ params }: PageProps<"/ops/[id]/attendance">) {
  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequireTier min="leader" next="/ops">
          {() => <Sheet params={params} />}
        </RequireTier>
      </Suspense>
    </div>
  );
}

type Row = { memberId: string; name: string; where: string; state: AttendanceState | null; slotted: boolean; away: boolean };

async function Sheet({ params }: { params: PageProps<"/ops/[id]/attendance">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const supabase = (await createClient())!;
  const [detail, members, records] = await Promise.all([
    getOp(id),
    listMembers(),
    supabase.from("attendance").select("member_id, state").eq("op_id", id),
  ]);
  if (!detail) notFound();
  // Logged leave covering the op's day: those absences are best marked excused.
  const day = detail.op.starts_at.slice(0, 10);
  const { data: leaves } = await supabase.from("leaves").select("member_id").lte("starts_on", day).gte("ends_on", day);
  const away = new Set(((leaves ?? []) as { member_id: string }[]).map((l) => l.member_id));
  const { op, slots, responses, now } = detail;
  const started = new Date(op.starts_at).getTime() <= now;
  const marks = new Map(((records.data ?? []) as { member_id: string; state: AttendanceState }[]).map((r) => [r.member_id, r.state]));
  const byId = new Map(members.map((m) => [m.id, m]));
  const name = (mid: string) => {
    const m = byId.get(mid);
    return m ? `${m.rank?.code ?? ""} ${m.callsign ?? m.discord_name}`.trim() : "Former member";
  };

  // Everyone slotted, then reserves, then anyone else already marked (walk-ins).
  const rows: Row[] = [];
  const seen = new Set<string>();
  const add = (mid: string, where: string, slotted: boolean) => {
    if (seen.has(mid)) return;
    seen.add(mid);
    rows.push({ memberId: mid, name: name(mid), where, state: marks.get(mid) ?? null, slotted, away: away.has(mid) || byId.get(mid)?.status === "loa" });
  };
  for (const s of slots) if (s.member_id) add(s.member_id, `${s.unit_label} · ${s.role.code}`, true);
  for (const r of responses) add(r.member_id, r.response === "reserve" ? "Reserve" : "Said absent", false);
  for (const mid of marks.keys()) add(mid, "Walk-in", false);

  const counts = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const r of rows) if (r.state) counts[r.state]++;
  const unmarked = rows.filter((r) => r.slotted && !r.state).length;
  const others = members.filter((m) => m.status !== "discharged" && !seen.has(m.id));
  const canTake = started && (op.status === "published" || op.status === "completed");

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/ops/${op.id}`} className="label-mono text-muted hover:text-text">
          ← View op
        </Link>
        <p className="eyebrow mt-6">Attendance</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <h1 className="display text-4xl">{op.name}</h1>
          <OpStatusBadge status={op.status} closed />
        </div>
        <p className="mt-2 font-mono text-sm"><LocalTime iso={op.starts_at} /></p>
      </div>

      {!canTake ? (
        <p className="card p-6 text-muted">
          {op.status === "draft" || op.status === "cancelled"
            ? "Attendance is only taken for published operations."
            : "Attendance opens when the operation starts."}
        </p>
      ) : (
        <>
          <div className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-4 text-sm">
            <span><span className="font-mono text-ok">{counts.present}</span> present</span>
            <span><span className="font-mono text-warn">{counts.late}</span> late</span>
            <span><span className="font-mono text-accent-hover">{counts.absent}</span> absent</span>
            <span><span className="font-mono">{counts.excused}</span> excused</span>
            <span className={unmarked ? "text-warn" : "text-muted"}><span className="font-mono">{unmarked}</span> slotted unmarked</span>
            <div className="ml-auto flex flex-wrap gap-2">
              {unmarked > 0 ? (
                <ActionForm action={markRemainingPresent} submitLabel="Mark remaining present" className="!space-y-0">
                  <input type="hidden" name="op_id" value={op.id} />
                </ActionForm>
              ) : null}
              {op.status === "published" ? (
                <ActionForm key={unmarked} action={completeAttendance} submitLabel="Complete attendance" buttonClassName="btn-primary px-4 py-2" className="!space-y-0">
                  <input type="hidden" name="op_id" value={op.id} />
                </ActionForm>
              ) : null}
            </div>
          </div>
          {op.status === "completed" ? (
            <p className="text-sm text-muted">This op is completed. You can still correct marks.</p>
          ) : null}

          {rows.length === 0 ? (
            <p className="card p-6 text-muted">Nobody signed up. Add anyone who turned up below.</p>
          ) : (
            <ul className="card divide-y divide-border/60">
              {rows.map((r) => (
                <li key={r.memberId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-48 flex-1">
                    <Link href={`/members/${r.memberId}`} className="hover:text-accent-hover">{r.name}</Link>
                    <p className="font-mono text-xs text-muted">
                      {r.where}
                      {r.away ? <span className="ml-2 text-warn">On leave: mark excused</span> : null}
                    </p>
                  </div>
                  <AttendanceButtons opId={op.id} memberId={r.memberId} current={r.state} name={r.name} />
                </li>
              ))}
            </ul>
          )}

          {others.length > 0 ? (
            <div className="card border-dashed p-4">
              <ActionForm action={recordAttendance} submitLabel="Add walk-in" className="flex flex-wrap items-end gap-3 !space-y-0">
                <input type="hidden" name="op_id" value={op.id} />
                <label className="text-sm">
                  <span className="block font-medium">Member</span>
                  <select name="member_id" defaultValue="" className={`${inputClass} mt-1.5 w-64`}>
                    <option value="" disabled>Choose…</option>
                    {others.map((m) => (
                      <option key={m.id} value={m.id}>{m.rank?.code ?? ""} {m.callsign ?? m.discord_name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="block font-medium">Mark</span>
                  <select name="state" defaultValue="present" className={`${inputClass} mt-1.5 w-36`}>
                    <option value="present">Present</option>
                    <option value="late">Late</option>
                    <option value="excused">Excused</option>
                  </select>
                </label>
              </ActionForm>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
