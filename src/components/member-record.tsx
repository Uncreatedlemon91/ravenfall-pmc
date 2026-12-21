import Link from "next/link";
import type { ReactNode } from "react";
import { addNote, deleteNote, proposeAward, proposePromotion, proposeQual, revokeQual, setMemberAdmin } from "@/app/members/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
import { PageBanner } from "@/components/page-banner";
import { Ribbon } from "@/components/ribbon";
import { SectionNav } from "@/components/section-nav";
import { pageArt } from "@/content/nav";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import type { getCatalogue, MemberRecord } from "@/lib/records";
import { wallpaperNamed } from "@/lib/wallpapers";

type Catalogue = Awaited<ReturnType<typeof getCatalogue>>;

const statusLabel = { active: "Active", loa: "Leave of absence", reserve: "Reserve", discharged: "Discharged" } as const;
const statusColor = { active: "text-ok", loa: "text-warn", reserve: "text-muted", discharged: "text-muted" } as const;
const statusDot = { active: "bg-ok", loa: "bg-warn", reserve: "bg-muted", discharged: "bg-border" } as const;
const tierLabel = { guest: "Guest", member: "Member", leader: "Leader", admin: "Admin" } as const;

/** One part of a personnel file: a numbered section in the page's index. */
export type RecordSection = { id: string; title: string; subtitle?: string; leaders?: boolean; wide?: boolean; node: ReactNode };

/**
 * The top of a personnel file: name and rank over artwork, the member's
 * portrait and status beside it, and their slot, service and attendance
 * along the foot.
 */
export function PersonnelBanner({ record, viewer, slotLabel }: { record: MemberRecord; viewer: CurrentProfile; slotLabel: string | null }) {
  const isLeader = hasTier(viewer, "leader");
  const seesPrivate = isLeader || viewer.id === record.id;
  const ribbons = record.awards.filter((a) => a.status === "approved");
  const today = new Date().toISOString().slice(0, 10);
  const leave = seesPrivate ? record.leaves.find((l) => l.starts_on <= today && l.ends_on >= today) : undefined;
  const a = record.attendance?.stats;

  return (
    <PageBanner
      wallpaper={wallpaperNamed(pageArt.members)}
      eyebrow="Unit · Personnel file"
      title={
        <>
          {record.rank ? <span className="text-accent">{record.rank.code} </span> : null}
          {record.callsign ?? record.discord_name}
        </>
      }
      back={{ href: "/members", label: "All members" }}
      aside={
        <div className="flex flex-col items-end gap-3">
          <Portrait record={record} size="h-20 w-20 sm:h-24 sm:w-24" />
          <StatusPill status={record.status} />
        </div>
      }
      stats={[
        { label: "Slot", value: <span className="font-mono text-lg">{slotLabel ?? "Unassigned"}</span> },
        { label: "In service", value: record.joined_at ? <span title={record.joined_at.slice(0, 10)}>{serviceLength(record.joined_at)}</span> : "—" },
        ...(record.timezone ? [{ label: "Time zone", value: <span className="text-lg">{record.timezone.replaceAll("_", " ")}</span> }] : []),
        ...(a ? [{ label: "Attendance, 30 days", value: pct(a.attended_30, a.counted_30) }] : []),
      ]}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted">
        <RankInsignia code={record.rank?.code} name={record.rank?.name} size={22} className="text-text" />
        <span>{record.rank?.name ?? "No rank"}</span>
        <span aria-hidden>·</span>
        <span>Discord {record.discord_name}</span>
        {isLeader ? (
          <>
            <span aria-hidden>·</span>
            <span>{tierLabel[record.tier]}</span>
          </>
        ) : null}
      </div>
      {ribbons.length ? (
        <div className="mt-4 flex max-w-sm flex-wrap gap-1" aria-label="Ribbon rack">
          {ribbons.map((r) => (
            <Ribbon key={r.id} colors={r.award.ribbon_colors} title={r.award.name} />
          ))}
        </div>
      ) : null}
      {record.bio ? <p className="mt-4 max-w-2xl border-l-2 border-accent/60 pl-3 text-text/90">{record.bio}</p> : null}
      {leave ? (
        <p className="mt-4 inline-block rounded-sm border border-warn/40 bg-bg/70 px-3 py-1.5 text-sm">
          On leave until {leave.ends_on}
          {leave.reason ? <span className="text-muted"> · {leave.reason}</span> : null}
        </p>
      ) : null}
    </PageBanner>
  );
}

/**
 * A member's service record. On their own page ("page") the sections run
 * down one column beside a numbered index; on the dashboard ("embedded")
 * a compact header leads and the sections sit two to a row.
 */
export function MemberRecordView({
  record,
  viewer,
  slotLabel,
  catalogue,
  extras = [],
  layout = "embedded",
}: {
  record: MemberRecord;
  viewer: CurrentProfile;
  slotLabel: string | null;
  catalogue: Catalogue;
  /** More sections (mentor, commendations), placed after the service record. */
  extras?: RecordSection[];
  layout?: "page" | "embedded";
}) {
  const isSelf = viewer.id === record.id;
  const isLeader = hasTier(viewer, "leader");
  const isAdmin = hasTier(viewer, "admin");
  const seesPending = isSelf || isLeader;
  const quals = record.quals.filter((q) => q.status === "approved" || (seesPending && q.status === "proposed"));
  const awards = record.awards.filter((a) => a.status === "approved" || (seesPending && a.status === "proposed"));

  const sections: RecordSection[] = [
    { id: "qualifications", title: "Qualifications", node: <QualList quals={quals} isAdmin={isAdmin} /> },
    { id: "awards", title: "Awards", node: <AwardList awards={awards} /> },
    { id: "rank-history", title: "Rank history", node: <RankHistory promotions={record.promotions} /> },
    ...(record.attendance
      ? [{ id: "attendance", title: "Attendance", subtitle: "Completed ops since joining. Excused ops and ops during logged leave don't count.", wide: true, node: <Attendance attendance={record.attendance} /> }]
      : []),
    ...extras,
    ...((isSelf || isLeader) && record.leaves.length > 0
      ? [{ id: "leave", title: "Leave of absence", node: <LeaveList leaves={record.leaves} /> }]
      : []),
    ...(isLeader && !isSelf
      ? [{ id: "notes", title: "Leadership notes", subtitle: "Leaders and admins only. Never shown to the member.", leaders: true, wide: true, node: <LeadershipNotes record={record} viewer={viewer} /> }]
      : []),
    ...(isLeader && (!isSelf || isAdmin)
      ? [{
          id: "actions",
          title: isAdmin ? "Award and promote" : "Recommend",
          subtitle: isAdmin ? "Your changes apply immediately." : "Your proposals go to the Platoon Leader or Platoon Sergeant for approval.",
          leaders: true,
          wide: true,
          node: <LeadershipActions record={record} catalogue={catalogue} isAdmin={isAdmin} />,
        }]
      : []),
    ...(isAdmin
      ? [{ id: "admin", title: "Admin", subtitle: "Permission tier and status. Discharging or setting Guest removes them from their slot.", leaders: true, wide: true, node: <AdminPanel record={record} isSelf={isSelf} /> }]
      : []),
  ];
  const n = (i: number) => String(i + 1).padStart(2, "0");

  if (layout === "page") {
    return (
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[13rem_1fr]">
        <div className="min-w-0 lg:row-span-full">
          <SectionNav items={sections.map((s, i) => ({ id: s.id, n: n(i), title: s.title, leaders: s.leaders }))} />
        </div>
        <div className="min-w-0 space-y-14">
          {sections.map((s, i) => (
            <Section key={s.id} n={n(i)} {...s} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <RecordHeader record={record} slotLabel={slotLabel} isLeader={isLeader} />
      <div className="grid gap-x-12 gap-y-12 lg:grid-cols-2">
        {sections.map((s, i) => (
          <div key={s.id} className={s.wide ? "lg:col-span-2" : ""}>
            <Section n={n(i)} {...s} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Section({ id, n, title, subtitle, leaders, node }: RecordSection & { n: string }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-32 border-t border-border pt-5 lg:scroll-mt-24">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-baseline gap-3">
          <span className="font-mono text-xs text-accent" aria-hidden>{n}</span>
          <span className="display text-2xl">{title}</span>
        </h2>
        {leaders ? <span className="label-mono text-warn">Leadership only</span> : null}
      </div>
      {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      <div className="mt-5 @container">{node}</div>
    </section>
  );
}

/** The dashboard's compact version of the banner. */
function RecordHeader({ record, slotLabel, isLeader }: { record: MemberRecord; slotLabel: string | null; isLeader: boolean }) {
  const ribbons = record.awards.filter((a) => a.status === "approved");
  const today = new Date().toISOString().slice(0, 10);
  const leave = record.leaves.find((l) => l.starts_on <= today && l.ends_on >= today);
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-5 p-6">
        <Portrait record={record} size="h-20 w-20" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-3">
            <RankInsignia code={record.rank?.code} name={record.rank?.name} size={26} className="text-text" />
            <span className="display truncate text-3xl">
              {record.rank ? <span className="text-accent">{record.rank.code} </span> : null}
              {record.callsign ?? record.discord_name}
            </span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {record.rank?.name ?? "No rank"} · Discord: {record.discord_name}
            {isLeader ? ` · ${tierLabel[record.tier]}` : ""}
          </p>
          {ribbons.length ? (
            <div className="mt-3 flex max-w-xs flex-wrap gap-1" aria-label="Ribbon rack">
              {ribbons.map((a) => (
                <Ribbon key={a.id} colors={a.award.ribbon_colors} title={a.award.name} />
              ))}
            </div>
          ) : null}
        </div>
        <StatusPill status={record.status} />
      </div>
      <dl className="flex flex-wrap border-t border-border text-sm">
        {[
          ["Slot", <span key="s" className="font-mono">{slotLabel ?? "Unassigned"}</span>],
          ["In service", record.joined_at ? serviceLength(record.joined_at) : "—"],
          ...(record.timezone ? [["Time zone", record.timezone.replaceAll("_", " ")]] : []),
        ].map(([label, value], i) => (
          <div key={String(label)} className={`px-6 py-3 ${i ? "border-l border-border" : ""}`}>
            <dt className="label-mono text-muted">{label}</dt>
            <dd className="mt-1">{value}</dd>
          </div>
        ))}
      </dl>
      {record.bio ? <p className="border-t border-border px-6 py-4 text-sm text-muted">{record.bio}</p> : null}
      {leave ? (
        <p className="border-t border-warn/40 bg-warn/10 px-6 py-2.5 text-sm">
          On leave until {leave.ends_on}
          {leave.reason ? <span className="text-muted"> · {leave.reason}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

function Portrait({ record, size }: { record: MemberRecord; size: string }) {
  return record.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element -- Discord avatar
    <img src={record.avatar_url} alt="" className={`${size} shrink-0 rounded-sm border border-border bg-surface-2 object-cover`} />
  ) : (
    <div className={`${size} flex shrink-0 items-center justify-center rounded-sm border border-border bg-surface-2 font-display text-3xl text-muted`} aria-hidden>
      {(record.callsign ?? record.discord_name).slice(0, 1).toUpperCase()}
    </div>
  );
}

function StatusPill({ status }: { status: MemberRecord["status"] }) {
  return (
    <span className="label-mono inline-flex items-center gap-2 rounded-sm border border-border bg-bg/70 px-2.5 py-1">
      <span className={`h-1.5 w-1.5 rounded-full ${statusDot[status]}`} aria-hidden />
      <span className={statusColor[status]}>{statusLabel[status]}</span>
    </span>
  );
}

/** "2 yr 3 mo", "5 mo", "12 days". */
function serviceLength(joined: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(joined).getTime()) / 864e5));
  if (days < 31) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.floor(days / 30.44);
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr` : "", m ? `${m} mo` : ""].filter(Boolean).join(" ");
}

function QualList({ quals, isAdmin }: { quals: MemberRecord["quals"]; isAdmin: boolean }) {
  if (quals.length === 0) return <Empty>No qualifications yet. Courses and handbook quizzes earn them; see the career path.</Empty>;
  return (
    <ul className="grid gap-2 @md:grid-cols-2 @3xl:grid-cols-3">
      {quals.map((q) => {
        const pending = q.status === "proposed";
        return (
          <li
            key={q.id}
            className={`flex items-center gap-3 rounded-sm border p-3 ${pending ? "border-dashed border-warn/50" : "border-border bg-surface/60"}`}
          >
            <span className={`flex h-10 w-14 shrink-0 items-center justify-center rounded-sm font-mono text-sm font-semibold ${pending ? "text-warn" : "bg-accent/15 text-accent"}`}>
              {q.qualification.code}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium" title={q.qualification.name}>{q.qualification.name}</span>
              <span className={`block text-xs ${pending ? "text-warn" : "text-muted"}`}>
                {pending ? "Awaiting sign-off" : q.awarded_at ? <>Since <LocalTime iso={q.awarded_at} withZone={false} dateOnly /></> : "Held"}
              </span>
            </span>
            {isAdmin && !pending ? (
              <ActionForm
                action={revokeQual}
                submitLabel="×"
                buttonClassName="px-1 text-lg leading-none text-muted hover:text-accent-hover"
                confirmMessage={`Revoke ${q.qualification.code}?`}
                className="!space-y-0"
              >
                <input type="hidden" name="member_qual_id" value={q.id} />
              </ActionForm>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function AwardList({ awards }: { awards: MemberRecord["awards"] }) {
  if (awards.length === 0) return <Empty>No awards yet.</Empty>;
  return (
    <ul className="divide-y divide-border/60 border-y border-border/60">
      {awards.map((a) => (
        <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-3">
          <Ribbon colors={a.award.ribbon_colors} title={a.award.name} className="mt-1" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">
              {a.award.name}
              {a.status === "proposed" ? <span className="label-mono ml-2 text-warn">Pending</span> : null}
            </p>
            {a.citation ? <p className="mt-0.5 text-muted">{a.citation}</p> : null}
          </div>
          {a.awarded_at ? (
            <span className="font-mono text-xs text-muted"><LocalTime iso={a.awarded_at} withZone={false} dateOnly /></span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RankHistory({ promotions }: { promotions: MemberRecord["promotions"] }) {
  if (promotions.length === 0) return <Empty>No rank changes recorded.</Empty>;
  return (
    <ol className="relative ml-1.5 space-y-4 border-l border-border pl-6">
      {promotions.map((p) => (
        <li key={p.id} className="relative">
          <span
            className={`absolute -left-[29px] top-1 h-2.5 w-2.5 rounded-full border-2 border-bg ${p.status === "approved" ? "bg-accent" : p.status === "proposed" ? "bg-warn" : "bg-border"}`}
            aria-hidden
          />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-mono text-muted">{p.from_rank?.code ?? "—"}</span>
            <span aria-hidden className="text-muted">→</span>
            <RankInsignia code={p.to_rank?.code} name={p.to_rank?.name} size={18} className="text-text" />
            <span className="font-mono text-accent">{p.to_rank?.code}</span>
            <span>{p.to_rank?.name}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {p.status === "approved" ? (p.effective_on ?? "") : <span className={p.status === "proposed" ? "text-warn" : ""}>{p.status === "proposed" ? "Proposed" : "Rejected"}</span>}
            {p.approver && p.status === "approved" ? ` · approved by ${p.approver.callsign ?? p.approver.discord_name}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}

function LeaveList({ leaves }: { leaves: MemberRecord["leaves"] }) {
  return (
    <ul className="divide-y divide-border/60 border-y border-border/60 text-sm">
      {leaves.map((l) => (
        <li key={l.id} className="flex flex-wrap gap-x-3 py-2.5">
          <span className="font-mono">{l.starts_on} → {l.ends_on}</span>
          {l.reason ? <span className="text-muted">{l.reason}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function LeadershipNotes({ record, viewer }: { record: MemberRecord; viewer: CurrentProfile }) {
  const severity = ["", "Note", "Warning", "Serious"];
  return (
    <>
      <ul className="space-y-3">
        {record.notes.map((n) => (
          <li key={n.id} className="rounded-sm border-l-2 border-border bg-surface/50 px-4 py-3 text-sm" style={{ borderColor: n.severity === 3 ? "var(--color-accent)" : n.severity === 2 ? "var(--color-warn)" : undefined }}>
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
      <ActionForm action={addNote} submitLabel="Add note" className="mt-5 max-w-2xl">
        <input type="hidden" name="member_id" value={record.id} />
        <textarea name="body" rows={3} maxLength={2000} aria-label="Note" placeholder="What happened, and what was agreed" className={inputClass} />
        <select name="severity" aria-label="Severity" defaultValue="1" className={`${inputClass} w-auto`}>
          <option value="1">Note</option>
          <option value="2">Warning</option>
          <option value="3">Serious</option>
        </select>
      </ActionForm>
    </>
  );
}

function LeadershipActions({ record, catalogue, isAdmin }: { record: MemberRecord; catalogue: Catalogue; isAdmin: boolean }) {
  const held = new Set(record.quals.filter((q) => q.status !== "rejected").map((q) => q.qualification.id));
  const verb = isAdmin ? "Award" : "Propose";
  return (
    <div className="grid gap-4 @3xl:grid-cols-3">
      <ActionForm action={proposeQual} submitLabel={`${verb} qualification`} className="rounded-sm border border-border bg-surface/50 p-4">
        <input type="hidden" name="member_id" value={record.id} />
        <label className="block text-sm font-medium" htmlFor="qualification_id">Qualification</label>
        <select id="qualification_id" name="qualification_id" defaultValue="" className={inputClass}>
          <option value="" disabled>Choose…</option>
          {catalogue.quals.filter((q) => !held.has(q.id)).map((q) => (
            <option key={q.id} value={q.id}>{q.code} · {q.name}</option>
          ))}
        </select>
      </ActionForm>
      <ActionForm action={proposeAward} submitLabel={isAdmin ? "Give award" : "Propose award"} className="rounded-sm border border-border bg-surface/50 p-4">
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
      <ActionForm action={proposePromotion} submitLabel={isAdmin ? "Change rank" : "Propose rank change"} className="rounded-sm border border-border bg-surface/50 p-4">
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
  );
}

function AdminPanel({ record, isSelf }: { record: MemberRecord; isSelf: boolean }) {
  return (
    <ActionForm action={setMemberAdmin} submitLabel="Save" className="flex flex-wrap items-end gap-4 rounded-sm border border-border bg-surface/50 p-4 !space-y-0">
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
  );
}

const stateStyle = { present: "text-ok", late: "text-warn", absent: "text-accent-hover", excused: "text-muted" } as const;
const stateBlock = { present: "bg-ok", late: "bg-warn", absent: "bg-accent", excused: "bg-surface-2" } as const;

function pct(attended: number, counted: number) {
  return counted ? `${Math.round((attended / counted) * 100)}%` : "—";
}

function Attendance({ attendance }: { attendance: NonNullable<MemberRecord["attendance"]> }) {
  const s = attendance.stats;
  const rate = (a: number, c: number) => (c ? Math.round((a / c) * 100) : null);
  return (
    <>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-border bg-border @2xl:grid-cols-4">
        {[
          { label: "Last 30 days", big: pct(s.attended_30, s.counted_30), small: `${s.attended_30}/${s.counted_30} ops`, bar: rate(s.attended_30, s.counted_30) },
          { label: "Last 90 days", big: pct(s.attended_90, s.counted_90), small: `${s.attended_90}/${s.counted_90} ops`, bar: rate(s.attended_90, s.counted_90) },
          { label: "Streak", big: String(s.streak), small: s.streak === 1 ? "op" : "ops in a row", bar: null },
          { label: "Total", big: String(s.attended_total), small: "ops attended", bar: null },
        ].map(({ label, big, small, bar }) => (
          <div key={label} className="bg-bg p-4">
            <dt className="label-mono text-muted">{label}</dt>
            <dd className="mt-2 font-display text-3xl font-semibold leading-none">{big}</dd>
            <dd className="mt-1 text-xs text-muted">{small}</dd>
            {bar !== null ? (
              <dd className="mt-3 h-1 rounded-full bg-surface-2" aria-hidden>
                <span className={`block h-1 rounded-full ${bar >= 75 ? "bg-ok" : bar >= 50 ? "bg-warn" : "bg-accent"}`} style={{ width: `${bar}%` }} />
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      {attendance.recent.length > 0 ? (
        <>
          <div className="mt-6 flex items-center gap-3">
            <p className="label-mono text-muted">Recent ops</p>
            <div className="flex gap-1" aria-hidden>
              {[...attendance.recent].reverse().map((r) => (
                <span key={r.op.id} title={`${r.op.name}: ${r.state}`} className={`h-3 w-3 rounded-[2px] ${stateBlock[r.state]}`} />
              ))}
            </div>
          </div>
          <ul className="mt-3 divide-y divide-border/60 border-y border-border/60 text-sm">
            {attendance.recent.map((r) => (
              <li key={r.op.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/ops/${r.op.id}`} className="truncate hover:text-accent-hover">{r.op.name}</Link>
                <span className="flex shrink-0 items-center gap-4">
                  <span className="text-xs text-muted"><LocalTime iso={r.op.starts_at} dateOnly /></span>
                  <span className={`w-16 text-right font-mono text-xs uppercase ${stateStyle[r.state]}`}>{r.state}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-4 text-sm text-muted">No ops recorded yet.</p>
      )}
    </>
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
