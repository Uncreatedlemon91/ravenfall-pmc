import type { ReactNode } from "react";
import { addNote, deleteNote, proposeAward, proposePromotion, proposeQual, revokeQual, setMemberAdmin } from "@/app/members/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
import { Ribbon } from "@/components/ribbon";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import type { getCatalogue, MemberRecord } from "@/lib/records";

type Catalogue = Awaited<ReturnType<typeof getCatalogue>>;

const statusLabel = { active: "Active", loa: "Leave of absence", reserve: "Reserve", discharged: "Discharged" } as const;
const statusColor = { active: "text-ok", loa: "text-warn", reserve: "text-muted", discharged: "text-muted" } as const;
const tierLabel = { guest: "Guest", member: "Member", leader: "Leader", admin: "Admin" } as const;

export function MemberRecordView({
  record,
  viewer,
  slotLabel,
  catalogue,
}: {
  record: MemberRecord;
  viewer: CurrentProfile;
  slotLabel: string | null;
  catalogue: Catalogue;
}) {
  const isSelf = viewer.id === record.id;
  const isLeader = hasTier(viewer, "leader");
  const isAdmin = hasTier(viewer, "admin");
  const seesPending = isSelf || isLeader;
  const quals = record.quals.filter((q) => q.status === "approved" || (seesPending && q.status === "proposed"));
  const awards = record.awards.filter((a) => a.status === "approved" || (seesPending && a.status === "proposed"));
  const approvedAwards = awards.filter((a) => a.status === "approved");
  const today = new Date().toISOString().slice(0, 10);
  const currentLeave = record.leaves.find((l) => l.starts_on <= today && l.ends_on >= today);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="card flex flex-wrap items-center gap-5 p-6">
        {record.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord avatar
          <img src={record.avatar_url} alt="" className="h-20 w-20 rounded-full border border-border" />
        ) : (
          <div className="h-20 w-20 rounded-full border border-border bg-surface-2" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <RankInsignia code={record.rank?.code} name={record.rank?.name} size={30} className="text-text" />
            <h2 className="display truncate text-3xl">
              {record.rank ? <span className="text-accent">{record.rank.code} </span> : null}
              {record.callsign ?? record.discord_name}
            </h2>
          </div>
          <p className="mt-1 text-sm text-muted">
            {record.rank?.name ?? "No rank"} · Discord: {record.discord_name}
            {isLeader ? ` · ${tierLabel[record.tier]}` : ""}
          </p>
          {approvedAwards.length > 0 ? (
            <div className="mt-3 flex max-w-xs flex-wrap gap-1" aria-label="Ribbon rack">
              {approvedAwards.map((a) => (
                <Ribbon key={a.id} colors={a.award.ribbon_colors} title={a.award.name} />
              ))}
            </div>
          ) : null}
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:text-right">
          <dt className="text-muted">Status</dt>
          <dd className={statusColor[record.status]}>{statusLabel[record.status]}</dd>
          <dt className="text-muted">Slot</dt>
          <dd className="font-mono">{slotLabel ?? "Unassigned"}</dd>
          <dt className="text-muted">Joined</dt>
          <dd>{record.joined_at ? <LocalTime iso={record.joined_at} withZone={false} dateOnly /> : "—"}</dd>
          {record.timezone ? (
            <>
              <dt className="text-muted">Time zone</dt>
              <dd>{record.timezone.replaceAll("_", " ")}</dd>
            </>
          ) : null}
        </dl>
        {record.bio ? <p className="w-full border-t border-border pt-4 text-sm text-muted">{record.bio}</p> : null}
        {currentLeave && (isSelf || isLeader) ? (
          <p className="w-full rounded-sm border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
            On leave until {currentLeave.ends_on}
            {currentLeave.reason ? <span className="text-muted"> · {currentLeave.reason}</span> : null}
          </p>
        ) : null}
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Panel title="Qualifications">
          {quals.length === 0 ? (
            <Empty>No qualifications yet.</Empty>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {quals.map((q) => (
                <li
                  key={q.id}
                  title={q.qualification.name}
                  className={`flex items-center gap-2 rounded-sm border px-2.5 py-1 text-sm ${
                    q.status === "approved" ? "border-accent/50" : "border-dashed border-warn/60 text-muted"
                  }`}
                >
                  <span className="font-mono text-xs text-accent">{q.qualification.code}</span>
                  <span>{q.qualification.name}</span>
                  {q.status === "proposed" ? <span className="text-xs text-warn">pending</span> : null}
                  {isAdmin && q.status === "approved" ? (
                    <ActionForm
                      action={revokeQual}
                      submitLabel="×"
                      buttonClassName="text-muted hover:text-accent-hover"
                      confirmMessage={`Revoke ${q.qualification.code}?`}
                      className="!space-y-0"
                    >
                      <input type="hidden" name="member_qual_id" value={q.id} />
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Awards">
          {awards.length === 0 ? (
            <Empty>No awards yet.</Empty>
          ) : (
            <ul className="space-y-4">
              {awards.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <Ribbon colors={a.award.ribbon_colors} title={a.award.name} className="mt-1" />
                  <div className="text-sm">
                    <p className="font-medium">
                      {a.award.name}
                      {a.status === "proposed" ? <span className="ml-2 text-xs text-warn">pending</span> : null}
                    </p>
                    {a.citation ? <p className="text-muted">{a.citation}</p> : null}
                    {a.awarded_at ? (
                      <p className="mt-0.5 text-xs text-muted">
                        <LocalTime iso={a.awarded_at} withZone={false} dateOnly />
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Rank history">
          {record.promotions.length === 0 ? (
            <Empty>No rank changes recorded.</Empty>
          ) : (
            <ol className="space-y-3 border-l border-border pl-4">
              {record.promotions.map((p) => (
                <li key={p.id} className="relative text-sm">
                  <span
                    className={`absolute -left-[21px] top-1.5 h-2 w-2 rounded-full ${p.status === "approved" ? "bg-accent" : p.status === "proposed" ? "bg-warn" : "bg-border"}`}
                    aria-hidden
                  />
                  <span className="font-mono">
                    {p.from_rank?.code ?? "—"} → {p.to_rank?.code}
                  </span>
                  <span className="text-muted">
                    {" "}
                    · {p.status === "approved" ? (p.effective_on ?? "") : p.status}
                    {p.approver && p.status === "approved" ? ` · approved by ${p.approver.callsign ?? p.approver.discord_name}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        {record.attendance ? <AttendancePanel attendance={record.attendance} /> : null}

        {(isSelf || isLeader) && record.leaves.length > 0 ? (
          <Panel title="Leave of absence">
            <ul className="space-y-2 text-sm">
              {record.leaves.map((l) => (
                <li key={l.id}>
                  <span className="font-mono">
                    {l.starts_on} → {l.ends_on}
                  </span>
                  {l.reason ? <span className="text-muted"> · {l.reason}</span> : null}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>

      {isLeader && !isSelf ? <LeadershipNotes record={record} viewer={viewer} /> : null}
      {isLeader && (!isSelf || isAdmin) ? <LeadershipActions record={record} catalogue={catalogue} isAdmin={isAdmin} /> : null}
      {isAdmin ? <AdminPanel record={record} isSelf={isSelf} /> : null}
    </div>
  );
}

function LeadershipNotes({ record, viewer }: { record: MemberRecord; viewer: CurrentProfile }) {
  const severity = ["", "Note", "Warning", "Serious"];
  return (
    <Panel title="Leadership notes" subtitle="Leaders and admins only. Never shown to the member.">
      <ul className="space-y-3">
        {record.notes.map((n) => (
          <li key={n.id} className="border-l-2 border-border pl-3 text-sm" style={{ borderColor: n.severity === 3 ? "var(--color-accent)" : n.severity === 2 ? "var(--color-warn)" : undefined }}>
            <p className="whitespace-pre-line">{n.body}</p>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
              <span>
                {severity[n.severity]} · {n.author?.callsign ?? n.author?.discord_name ?? "Unknown"} ·{" "}
                <LocalTime iso={n.created_at} withZone={false} />
              </span>
              {hasTier(viewer, "admin") || n.author_id === viewer.id ? (
                <ActionForm action={deleteNote} submitLabel="Delete" buttonClassName="hover:text-accent-hover" confirmMessage="Delete this note?" className="!space-y-0">
                  <input type="hidden" name="note_id" value={n.id} />
                </ActionForm>
              ) : null}
            </div>
          </li>
        ))}
        {record.notes.length === 0 ? <Empty>No notes.</Empty> : null}
      </ul>
      <ActionForm action={addNote} submitLabel="Add note" className="mt-5 border-t border-border pt-5">
        <input type="hidden" name="member_id" value={record.id} />
        <textarea name="body" rows={3} maxLength={2000} aria-label="Note" placeholder="What happened, and what was agreed" className={inputClass} />
        <select name="severity" aria-label="Severity" defaultValue="1" className={`${inputClass} w-auto`}>
          <option value="1">Note</option>
          <option value="2">Warning</option>
          <option value="3">Serious</option>
        </select>
      </ActionForm>
    </Panel>
  );
}

function LeadershipActions({ record, catalogue, isAdmin }: { record: MemberRecord; catalogue: Catalogue; isAdmin: boolean }) {
  const held = new Set(record.quals.filter((q) => q.status !== "rejected").map((q) => q.qualification.id));
  const verb = isAdmin ? "Award" : "Propose";
  return (
    <Panel
      title={isAdmin ? "Award and promote" : "Recommend"}
      subtitle={isAdmin ? "Your changes apply immediately." : "Your proposals go to the Platoon Leader or Platoon Sergeant for approval."}
    >
      <div className="grid gap-6 md:grid-cols-3">
        <ActionForm action={proposeQual} submitLabel={`${verb} qualification`}>
          <input type="hidden" name="member_id" value={record.id} />
          <label className="block text-sm font-medium" htmlFor="qualification_id">Qualification</label>
          <select id="qualification_id" name="qualification_id" defaultValue="" className={inputClass}>
            <option value="" disabled>Choose…</option>
            {catalogue.quals.filter((q) => !held.has(q.id)).map((q) => (
              <option key={q.id} value={q.id}>{q.code} · {q.name}</option>
            ))}
          </select>
        </ActionForm>
        <ActionForm action={proposeAward} submitLabel={`${verb} award`}>
          <input type="hidden" name="member_id" value={record.id} />
          <label className="block text-sm font-medium" htmlFor="award_id">Award</label>
          <select id="award_id" name="award_id" defaultValue="" className={inputClass}>
            <option value="" disabled>Choose…</option>
            {catalogue.awards.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <textarea name="citation" rows={2} maxLength={1000} aria-label="Citation" placeholder="Citation: what they did" className={inputClass} />
        </ActionForm>
        <ActionForm action={proposePromotion} submitLabel={isAdmin ? "Change rank" : "Propose rank change"}>
          <input type="hidden" name="member_id" value={record.id} />
          <label className="block text-sm font-medium" htmlFor="rank_id">New rank</label>
          <select id="rank_id" name="rank_id" defaultValue="" className={inputClass}>
            <option value="" disabled>Choose…</option>
            {catalogue.ranks.filter((r) => r.id !== record.rank?.id).map((r) => (
              <option key={r.id} value={r.id}>{r.code} · {r.name}</option>
            ))}
          </select>
          <p className="text-xs text-muted">Some ranks need qualifications first (PVT: RASP, SGT: FTL, SSG: SL, SFC and officers: PLT).</p>
        </ActionForm>
      </div>
    </Panel>
  );
}

function AdminPanel({ record, isSelf }: { record: MemberRecord; isSelf: boolean }) {
  return (
    <Panel title="Admin" subtitle="Permission tier and status. Discharging or setting Guest removes them from their slot.">
      <ActionForm action={setMemberAdmin} submitLabel="Save" className="flex flex-wrap items-end gap-4 !space-y-0">
        <input type="hidden" name="member_id" value={record.id} />
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Tier</span>
          <select name="tier" defaultValue={record.tier} disabled={isSelf} className={inputClass}>
            <option value="member">Member</option>
            <option value="leader">Leader (SL/FTL)</option>
            <option value="admin">Admin (PL/PSG)</option>
            <option value="guest">Guest (remove membership)</option>
          </select>
          {isSelf ? <input type="hidden" name="tier" value={record.tier} /> : null}
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Status</span>
          <select name="status" defaultValue={record.status} className={inputClass}>
            <option value="active">Active</option>
            <option value="loa">Leave of absence</option>
            <option value="reserve">Reserve</option>
            <option value="discharged">Discharged</option>
          </select>
        </label>
      </ActionForm>
    </Panel>
  );
}

const stateStyle = { present: "text-ok", late: "text-warn", absent: "text-accent-hover", excused: "text-muted" } as const;

function pct(attended: number, counted: number) {
  return counted ? `${Math.round((attended / counted) * 100)}%` : "—";
}

function AttendancePanel({ attendance }: { attendance: NonNullable<MemberRecord["attendance"]> }) {
  const s = attendance.stats;
  return (
    <Panel title="Attendance" subtitle="Completed ops since joining. Excused ops and ops during logged leave don't count.">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ["Last 30 days", pct(s.attended_30, s.counted_30), `${s.attended_30}/${s.counted_30}`],
          ["Last 90 days", pct(s.attended_90, s.counted_90), `${s.attended_90}/${s.counted_90}`],
          ["Streak", String(s.streak), s.streak === 1 ? "op" : "ops in a row"],
          ["Total", String(s.attended_total), "ops attended"],
        ].map(([label, big, small]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 font-mono text-2xl">{big}</dd>
            <dd className="text-xs text-muted">{small}</dd>
          </div>
        ))}
      </dl>
      {attendance.recent.length > 0 ? (
        <ul className="mt-5 space-y-1.5 border-t border-border pt-4 text-sm">
          {attendance.recent.map((r) => (
            <li key={r.op.id} className="flex items-center justify-between gap-3">
              <span className="truncate">{r.op.name}</span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="text-xs text-muted"><LocalTime iso={r.op.starts_at} dateOnly /></span>
                <span className={`w-16 text-right font-mono text-xs uppercase ${stateStyle[r.state]}`}>{r.state}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted">No ops recorded yet.</p>
      )}
    </Panel>
  );
}

export function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="card p-5" aria-label={title}>
      <h3 className="display text-lg">{title}</h3>
      {subtitle ? <p className="mt-1 text-xs text-muted">{subtitle}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
