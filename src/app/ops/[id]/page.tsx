import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { claimSlot, leaveSlot, respond } from "@/app/ops/actions";
import { ActionForm } from "@/components/action-form";
import { Countdown } from "@/components/countdown";
import { CoverImage } from "@/components/cover-image";
import { Debrief } from "@/components/ops/debrief";
import { LocalTime } from "@/components/local-time";
import { OpStatusBadge } from "@/components/ops/op-status";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { coverFor } from "@/lib/wallpapers";
import { getOp, groupSlots, signupOpen, type OpDetail, type OpPerson, type OpSlot } from "@/lib/ops";

export const metadata: Metadata = { title: "Operation" };

export default function OpPage({ params }: PageProps<"/ops/[id]">) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <Link href="/ops" className="label-mono text-muted hover:text-text">
        ← All operations
      </Link>
      <div className="mt-6">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/ops">
            {(viewer) => <Operation params={params} viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function Operation({ params, viewer }: { params: PageProps<"/ops/[id]">["params"]; viewer: CurrentProfile }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const detail = await getOp(id);
  if (!detail) notFound();
  const { op, slots, responses, people, now } = detail;
  const open = signupOpen(op, now);
  const started = new Date(op.starts_at).getTime() <= now;
  const isLeader = hasTier(viewer, "leader");
  const mySlot = slots.find((s) => s.member_id === viewer.id);
  const myResponse = responses.find((r) => r.member_id === viewer.id)?.response;
  const filled = slots.filter((s) => s.member_id).length;
  const cover = coverFor(op);

  return (
    <div className="space-y-10">
      <header className="relative isolate flex min-h-64 flex-wrap items-end justify-between gap-6 overflow-hidden rounded-sm border border-border p-6 sm:min-h-80 sm:p-8">
        {cover ? (
          <>
            <CoverImage wallpaper={cover} sizes="(min-width: 1152px) 1104px, 100vw" priority className="-z-20 object-[50%_30%]" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/75 to-bg/20" aria-hidden />
          </>
        ) : null}
        <div>
          <p className="eyebrow">{op.kind === "training" ? "Training" : "Operation"}</p>
          <h1 className="display mt-3 text-4xl sm:text-5xl">{op.name}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <OpStatusBadge status={op.status} closed={!open} />
            <span className="font-mono text-sm"><LocalTime iso={op.starts_at} /></span>
            {op.status === "published" && !started ? (
              <Countdown iso={op.starts_at} durationMin={op.duration_min} className="font-mono text-sm text-accent" />
            ) : null}
          </div>
          {op.status === "published" && !started ? (
            <a href={`/ops/${op.id}/calendar`} className="mt-4 inline-flex items-center gap-2 text-sm text-muted hover:text-text" download>
              <CalendarIcon /> Add to calendar
            </a>
          ) : null}
        </div>
        {isLeader ? (
          <div className="flex flex-wrap gap-2">
            {started && (op.status === "published" || op.status === "completed") ? (
              <Link href={`/ops/${op.id}/attendance`} className={op.status === "published" ? "btn-primary px-5 py-2.5" : "btn-ghost px-5 py-2.5"}>
                {op.status === "published" ? "Take attendance" : "Attendance"}
              </Link>
            ) : null}
            <Link href={`/ops/${op.id}/edit`} className="btn-ghost px-5 py-2.5">Edit op</Link>
          </div>
        ) : null}
      </header>

      <dl className="card flex flex-wrap gap-x-12 gap-y-4 p-5 text-sm">
        {op.map ? <Fact label="Map">{op.map}</Fact> : null}
        {op.game_mode ? <Fact label="Mode">{op.game_mode}</Fact> : null}
        <Fact label="Duration">{Math.floor(op.duration_min / 60)}h {String(op.duration_min % 60).padStart(2, "0")}m</Fact>
        <Fact label="Sign-up closes">{op.signup_cutoff ? <LocalTime iso={op.signup_cutoff} withZone={false} /> : "At start"}</Fact>
        <Fact label="Slots filled"><span className="font-mono">{filled}/{slots.length}</span></Fact>
      </dl>

      {op.status === "draft" ? (
        <p className="card border-warn/50 p-4 text-sm text-warn">Draft. Only leaders can see this op until it is published.</p>
      ) : op.status === "cancelled" ? (
        <p className="card border-accent/60 p-4 text-sm text-accent-hover">This operation was cancelled.</p>
      ) : null}

      <YourSignup opId={op.id} open={open} mySlot={mySlot} myResponse={myResponse} published={op.status === "published"} />

      {op.notes ? (
        <section className="card p-5" aria-label="Notes">
          <h2 className="font-display text-sm uppercase tracking-[0.18em] text-muted">Notes</h2>
          <p className="mt-2 whitespace-pre-line">{op.notes}</p>
        </section>
      ) : null}

      <section aria-labelledby="slots">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="slots" className="display text-2xl">Op ORBAT</h2>
          <p className="text-sm text-muted">
            {open ? "Claim one open slot. Locked slots need qualifications you don't hold yet." : "Sign-up is closed. Ask a leader for changes."}
          </p>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {groupSlots(slots).map((g) => (
            <div key={g.label} className="card p-4" role="group" aria-label={g.label}>
              <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">{g.label}</h3>
              <ul className="mt-2 divide-y divide-border/60">
                {g.items.map((s) => (
                  <SlotRow key={s.id} slot={s} holder={s.member_id ? people.get(s.member_id) : undefined} viewerId={viewer.id} open={open} isLeader={isLeader} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <Responses responses={responses} people={people} />

      {op.status === "completed" ? <Debrief op={op} viewer={viewer} people={people} now={now} /> : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}

function YourSignup({
  opId,
  open,
  published,
  mySlot,
  myResponse,
}: {
  opId: number;
  open: boolean;
  published: boolean;
  mySlot: OpSlot | undefined;
  myResponse: "reserve" | "absent" | undefined;
}) {
  if (!published) return null;
  const status = mySlot
    ? `You're in ${mySlot.unit_label} as ${mySlot.role.name}.`
    : myResponse === "reserve"
      ? "You're attending as reserve."
      : myResponse === "absent"
        ? "You've marked yourself absent."
        : "You haven't signed up yet.";
  return (
    <section className="card flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-accent p-5" aria-label="Your sign-up">
      <div>
        <p className="eyebrow">Your sign-up</p>
        <p className="mt-2 text-lg">{status}</p>
      </div>
      {open ? (
        <div className="flex flex-wrap gap-2">
          {mySlot ? (
            <ActionForm action={leaveSlot} submitLabel="Leave slot" className="!space-y-0" toast>
              <input type="hidden" name="op_id" value={opId} />
            </ActionForm>
          ) : null}
          {(["reserve", "absent"] as const)
            .filter((r) => r !== myResponse)
            .map((r) => (
              <ActionForm key={r} action={respond} submitLabel={r === "reserve" ? "Attend as reserve" : "Mark absent"} className="!space-y-0" toast>
                <input type="hidden" name="op_id" value={opId} />
                <input type="hidden" name="response" value={r} />
              </ActionForm>
            ))}
          {myResponse ? (
            <ActionForm action={respond} submitLabel="Clear response" buttonClassName="px-3 py-2 text-sm text-muted hover:text-text" className="!space-y-0" toast>
              <input type="hidden" name="op_id" value={opId} />
              <input type="hidden" name="response" value="" />
            </ActionForm>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted">Sign-up closed.</p>
      )}
    </section>
  );
}

function SlotRow({
  slot,
  holder,
  viewerId,
  open,
  isLeader,
}: {
  slot: OpSlot;
  holder: OpPerson | undefined;
  viewerId: string;
  open: boolean;
  isLeader: boolean;
}) {
  const mine = slot.member_id === viewerId;
  const locked = slot.missing.length > 0;
  return (
    <li className={`flex min-h-12 items-center gap-3 py-2 text-sm sm:min-h-0 ${mine ? "-mx-2 rounded-sm bg-accent/10 px-2" : ""}`}>
      <span
        title={slot.role.name}
        className={`w-12 shrink-0 font-mono text-xs ${slot.role.is_leader ? "text-accent" : "text-muted"}`}
      >
        {slot.role.code}
      </span>
      <span className="min-w-0 flex-1 truncate">
        {slot.member_id ? (
          <>
            <Link href={`/members/${slot.member_id}`} className="hover:text-accent-hover">
              {holder ? `${holder.rank_code ?? ""} ${holder.callsign ?? holder.discord_name}`.trim() : "Member"}
            </Link>
            {slot.qual_override && isLeader ? <span className="ml-2 text-xs text-warn" title="Placed by a leader without the required qualifications">override</span> : null}
          </>
        ) : (
          <span className="italic text-muted/70">{slot.title ?? slot.role.name}</span>
        )}
      </span>
      {!slot.member_id && open ? (
        locked ? (
          <span className="flex shrink-0 items-center gap-1 text-xs text-muted" title={`Requires: ${slot.missing.join(", ")}`}>
            <LockIcon /> {slot.missing.join(", ")}
          </span>
        ) : (
          <ActionForm
            action={claimSlot}
            submitLabel="Claim"
            buttonClassName="btn-ghost min-h-10 border-accent/60 px-4 py-2 text-sm text-accent hover:bg-accent hover:text-bg sm:min-h-0 sm:px-3 sm:py-1 sm:text-xs"
            className="!space-y-0 shrink-0"
            toast
          >
            <input type="hidden" name="op_slot_id" value={slot.id} />
          </ActionForm>
        )
      ) : mine ? (
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-widest text-ok">You</span>
      ) : null}
    </li>
  );
}

function CalendarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M5 1v2h6V1h2v2h1a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h1V1h2Zm8 6H3v6h10V7Z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-label="Locked" role="img" className="text-muted">
      <path fill="currentColor" d="M4 7V5a4 4 0 1 1 8 0v2h1a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1Zm2 0h4V5a2 2 0 1 0-4 0v2Z" />
    </svg>
  );
}

function Responses({ responses, people }: { responses: OpDetail["responses"]; people: OpDetail["people"] }) {
  if (responses.length === 0) return null;
  const name = (id: string) => {
    const p = people.get(id);
    return p ? `${p.rank_code ?? ""} ${p.callsign ?? p.discord_name}`.trim() : "Member";
  };
  return (
    <section className="grid gap-4 sm:grid-cols-2">
      {(["reserve", "absent"] as const).map((r) => {
        const list = responses.filter((x) => x.response === r);
        return (
          <div key={r} className="card p-4">
            <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">
              {r === "reserve" ? "Reserve" : "Absent"} ({list.length})
            </h3>
            <p className="mt-2 text-sm">{list.length ? list.map((x) => name(x.member_id)).join(", ") : "None"}</p>
          </div>
        );
      })}
    </section>
  );
}
