import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, ViewTransition, type ReactNode } from "react";
import { answerSwap, claimSlot, leaveSlot, messageOp, nudgeOp, requestSwap, respond } from "@/app/ops/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { Countdown } from "@/components/countdown";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { Debrief } from "@/components/ops/debrief";
import { LocalTime } from "@/components/local-time";
import { OpStatusBadge } from "@/components/ops/op-status";
import { SectionHeading } from "@/components/section-heading";
import { getCurrentProfile, hasTier, type CurrentProfile } from "@/lib/auth";
import { channelFor } from "@/lib/comms";
import { commsName } from "@/content/nav";
import { coverFor } from "@/lib/wallpapers";
import { briefingFields, getOp, getPublicOp, groupSlots, signupOpen, signupOpenNow, type OpDetail, type OpPerson, type OpSlot, type OpSwap } from "@/lib/ops";

export const metadata: Metadata = { title: "Operation" };

export default function OpPage({ params }: PageProps<"/ops/[id]">) {
  return (
    <Suspense fallback={<BannerSkeleton wide />}>
      <Gate params={params} />
    </Suspense>
  );
}

/** Members get the full op; visitors and applicants get the public briefing. */
async function Gate({ params }: { params: PageProps<"/ops/[id]">["params"] }) {
  const viewer = await getCurrentProfile();
  if (viewer && hasTier(viewer, "member")) return <Operation params={params} viewer={viewer} />;
  return <PublicBriefing params={params} signedIn={!!viewer} />;
}

const duration = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;

async function PublicBriefing({ params, signedIn }: { params: PageProps<"/ops/[id]">["params"]; signedIn: boolean }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const op = await getPublicOp(id);
  if (!op) notFound();
  const filled = op.slots_total - op.slots_open;
  const pct = op.slots_total ? (filled / op.slots_total) * 100 : 0;
  const upcoming = op.status === "published";
  const open = signupOpenNow(op);

  return (
    <>
      <PageBanner
        wallpaper={coverFor(op)}
        eyebrow={op.kind === "training" ? "Field · Training" : "Field · Operation"}
        title={op.name}
        back={{ href: "/ops", label: "All operations" }}
        stats={[
          ...(op.map ? [{ label: "Map", value: op.map }] : []),
          ...(op.game_mode ? [{ label: "Mode", value: op.game_mode }] : []),
          { label: "Duration", value: duration(op.duration_min) },
          { label: "Slots filled", value: <>{filled}<span className="text-muted">/{op.slots_total}</span></> },
        ]}
      >
        <div className="flex flex-wrap items-center gap-3">
          <OpStatusBadge status={op.status} closed={!open} />
          <span className="font-mono text-sm"><LocalTime iso={op.starts_at} /></span>
          {upcoming ? <Countdown iso={op.starts_at} durationMin={op.duration_min} className="font-mono text-sm text-accent" /> : null}
        </div>
        {upcoming ? (
          <a href={`/ops/${op.id}/calendar`} className="mt-4 inline-flex items-center gap-2 text-sm text-muted hover:text-text" download>
            <CalendarIcon /> Add to calendar
          </a>
        ) : null}
      </PageBanner>
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="join" className="min-w-0 space-y-5">
          <SectionHeading id="join" n={1}>{upcoming ? "Deploy with us" : "After action"}</SectionHeading>
          <div className="relative rounded-sm border border-accent/40 bg-surface/50 p-6 sm:p-8">
            <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden />
            <p className="display text-2xl">
              {!upcoming
                ? "This operation is complete"
                : !open
                  ? "Sign-up for this one has closed"
                  : op.slots_open > 0
                    ? `${op.slots_open} ${op.slots_open === 1 ? "slot" : "slots"} still open`
                    : "Every slot is taken"}
            </p>
            <p className="mt-2 max-w-xl text-muted">
              {upcoming
                ? open
                  ? "Slots, the briefing and who is going are for Ravenfall members. Apply now: approved recruits can claim a Rifleman slot from day one."
                  : "There's always a next op. Apply now, and once approved you can claim a Rifleman slot on the next one."
                : "Members see the full after-action report, commendations and footage. Join to be on the next one."}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/apply" className="btn-primary px-5 py-2.5">{signedIn ? "Finish your application" : "Apply to join"}</Link>
              {signedIn ? null : (
                <Link href={`/login?next=/ops/${op.id}`} className="btn-ghost px-5 py-2.5">Member sign-in</Link>
              )}
            </div>
          </div>
        </section>
        <aside aria-labelledby="at-a-glance" className="space-y-5">
          <SectionHeading id="at-a-glance" n={2}>At a glance</SectionHeading>
          <dl className="divide-y divide-border/60 rounded-sm border border-border bg-surface/40 text-sm">
            <Row label="Starts"><LocalTime iso={op.starts_at} /></Row>
            {upcoming ? (
              <Row label="Sign-up closes">{op.signup_cutoff ? <LocalTime iso={op.signup_cutoff} withZone={false} /> : "At start"}</Row>
            ) : null}
            <Row label="Type">{op.kind === "training" ? "Training" : "Operation"}</Row>
            <Row label="Slots">
              <span className="block text-right">
                {filled}/{op.slots_total} filled
                <span className="mt-1.5 block h-0.5 w-24 bg-surface-2" aria-hidden>
                  <span data-fill className="block h-0.5 bg-accent" style={{ width: `${pct}%` }} />
                </span>
              </span>
            </Row>
          </dl>
          <p className="text-sm text-muted">
            Times are shown in your time zone. <Link href="/#faq" className="text-accent hover:text-accent-hover">Questions? Read the FAQ</Link>.
          </p>
        </aside>
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <dt className="label-mono text-muted">{label}</dt>
      <dd className="text-right font-mono text-xs">{children}</dd>
    </div>
  );
}

async function Operation({ params, viewer }: { params: PageProps<"/ops/[id]">["params"]; viewer: CurrentProfile }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [detail, channel] = await Promise.all([getOp(id), channelFor({ op_id: id })]);
  if (!detail) notFound();
  const { op, slots, responses, people, now, swaps, reservePosition, messages, silent } = detail;
  const briefing = briefingFields.filter((f) => op[f.key]);
  const open = signupOpen(op, now);
  const started = new Date(op.starts_at).getTime() <= now;
  const isLeader = hasTier(viewer, "leader");
  const mySlot = slots.find((s) => s.member_id === viewer.id);
  const myResponse = responses.find((r) => r.member_id === viewer.id)?.response;
  const filled = slots.filter((s) => s.member_id).length;
  // Sections are numbered in order; the ones an op lacks are skipped.
  let section = op.status === "published" ? 1 : 0;
  const next = () => ++section;

  return (
    <>
      <PageBanner
        wallpaper={coverFor(op)}
        eyebrow={op.kind === "training" ? "Field · Training" : "Field · Operation"}
        title={op.name}
        back={{ href: "/ops", label: "All operations" }}
        aside={
          isLeader ? (
            <div className="flex flex-wrap gap-2">
              {started && (op.status === "published" || op.status === "completed") ? (
                <Link href={`/ops/${op.id}/attendance`} className={op.status === "published" ? "btn-primary px-5 py-2.5" : "btn-ghost bg-bg/60 px-5 py-2.5"}>
                  {op.status === "published" ? "Take attendance" : "Attendance"}
                </Link>
              ) : null}
              <Link href={`/ops/${op.id}/edit`} className="btn-ghost bg-bg/60 px-5 py-2.5">Edit op</Link>
            </div>
          ) : null
        }
        stats={[
          ...(op.map ? [{ label: "Map", value: op.map }] : []),
          ...(op.game_mode ? [{ label: "Mode", value: op.game_mode }] : []),
          { label: "Duration", value: `${Math.floor(op.duration_min / 60)}h ${String(op.duration_min % 60).padStart(2, "0")}m` },
          { label: "Sign-up closes", value: op.signup_cutoff ? <LocalTime iso={op.signup_cutoff} withZone={false} /> : "At start" },
          { label: "Slots filled", value: <>{filled}<span className="text-muted">/{slots.length}</span></> },
        ]}
      >
        <div className="flex flex-wrap items-center gap-3">
          <OpStatusBadge status={op.status} closed={!open} />
          <span className="font-mono text-sm"><LocalTime iso={op.starts_at} /></span>
          {op.status === "published" && !started ? (
            <Countdown iso={op.starts_at} durationMin={op.duration_min} className="font-mono text-sm text-accent" />
          ) : null}
        </div>
        {(op.status === "published" && !started) || channel ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {op.status === "published" && !started ? (
              <a href={`/ops/${op.id}/calendar`} className="inline-flex items-center gap-2 text-muted hover:text-text" download>
                <CalendarIcon /> Add to calendar
              </a>
            ) : null}
            {channel ? (
              <Link href={`/comms/${channel.id}`} className="inline-flex items-center gap-2 text-muted hover:text-text">
                <span aria-hidden className="font-mono text-xs text-accent">#</span> Op channel on {commsName}
                {channel.unread ? <span className="rounded-sm bg-accent px-1.5 py-px font-mono text-[10px] font-semibold text-bg">{channel.unread} new</span> : null}
              </Link>
            ) : op.status === "published" && !started && hasTier(viewer, "member") ? (
              <span className="inline-flex items-center gap-2 text-muted">
                <span aria-hidden className="font-mono text-xs text-accent">#</span>
                {open ? "Claim a slot or go reserve to join the op channel" : "Slotted members talk on the op channel"}
              </span>
            ) : null}
          </div>
        ) : null}
      </PageBanner>
      <div className="mx-auto max-w-6xl space-y-12 px-5 py-12">
        {op.status === "draft" ? (
          <p className="rounded-sm border border-warn/50 bg-warn/5 p-4 text-sm text-warn">Draft. Only leaders can see this op until it is published.</p>
        ) : op.status === "cancelled" ? (
          <p className="rounded-sm border border-accent/60 bg-accent/5 p-4 text-sm text-accent-hover">This operation was cancelled.</p>
        ) : null}

        <YourSignup
          opId={op.id}
          open={open}
          mySlot={mySlot}
          myResponse={myResponse}
          published={op.status === "published"}
          reservePosition={reservePosition}
          swaps={swaps.filter((w) => w.from_id === viewer.id || w.to_id === viewer.id)}
          viewerId={viewer.id}
          slots={slots}
          people={people}
        />

        {messages.length || (isLeader && op.status === "published") ? (
          <section aria-labelledby="updates" className="space-y-5">
            <SectionHeading id="updates" n={next()}>Updates</SectionHeading>
            {isLeader && op.status === "published" ? (
              <ActionForm action={messageOp} submitLabel="Send to the op" buttonClassName="btn-primary px-4 py-2 text-sm" className="max-w-3xl" toast>
                <input type="hidden" name="op_id" value={op.id} />
                <textarea
                  name="body"
                  rows={2}
                  minLength={2}
                  maxLength={500}
                  required
                  aria-label="Message to everyone in this op"
                  placeholder="Server changed to EU-2; muster 15 minutes early…"
                  className={inputClass}
                />
                <p className="text-xs text-muted">Goes to the inbox of everyone slotted or on reserve, and stays here.</p>
              </ActionForm>
            ) : null}
            {messages.length ? (
              <ul className="max-w-3xl space-y-2">
                {messages.map((m) => (
                  <li key={m.id} className="relative rounded-sm border border-border bg-surface/40 p-4 pl-5">
                    <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden />
                    <p className="whitespace-pre-line text-sm leading-relaxed">{m.body}</p>
                    <p className="mt-1.5 text-xs text-muted">
                      {m.author ? (m.author.callsign ?? m.author.discord_name) : "Leadership"} · <LocalTime iso={m.created_at} withZone={false} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {briefing.length || op.notes ? (
          <section aria-labelledby="briefing" className="space-y-5">
            <SectionHeading id="briefing" n={next()}>Briefing</SectionHeading>
            <div className="relative max-w-3xl divide-y divide-border/60 rounded-sm border border-border bg-surface/40">
              <span className="absolute inset-y-0 left-0 w-0.5 bg-accent/60" aria-hidden />
              {briefing.map((f, i) => (
                <div key={f.key} data-type className="p-6">
                  <h3 className="label-mono text-accent">
                    <span className="text-muted">{String(i + 1).padStart(2, "0")} ·</span> {f.label}
                  </h3>
                  <p className="mt-2 whitespace-pre-line leading-relaxed">{op[f.key]}</p>
                </div>
              ))}
              {op.notes ? (
                <div data-type className="p-6">
                  {briefing.length ? <h3 className="label-mono text-muted">Other notes</h3> : null}
                  <p className={`whitespace-pre-line leading-relaxed ${briefing.length ? "mt-2" : ""}`}>{op.notes}</p>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="slots" className="space-y-5">
          <SectionHeading
            id="slots"
            n={next()}
            aside={
              <p className="text-sm text-muted">
                {open ? "Claim one open slot. Locked slots need qualifications you don't hold yet." : "Sign-up is closed. Ask a leader for changes."}
              </p>
            }
          >
            Op ORBAT
          </SectionHeading>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {groupSlots(slots).map((g) => {
              const held = g.items.filter((s) => s.member_id).length;
              const pct = g.items.length ? (held / g.items.length) * 100 : 0;
              return (
                <div
                  key={g.label}
                  data-reveal
                  role="group"
                  aria-label={g.label}
                  className="group relative overflow-hidden rounded-sm border border-border bg-surface/40 transition-colors hover:border-muted/60"
                >
                  <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-500 group-hover:scale-x-100" />
                  <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <h3 className="label-mono text-text">{g.label}</h3>
                    <div className="w-16 text-right" title={`${held} of ${g.items.length} slots filled`}>
                      <p className="font-mono text-xs">
                        {held}
                        <span className="text-muted">/{g.items.length}</span>
                      </p>
                      <div className="mt-1 h-0.5 bg-surface-2" aria-hidden>
                        <div data-fill className="h-0.5 bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </header>
                  <ul className="divide-y divide-border/60 px-4 py-1">
                    {g.items.map((s) => (
                      <SlotRow
                        key={s.id}
                        slot={s}
                        holder={s.member_id ? people.get(s.member_id) : undefined}
                        viewerId={viewer.id}
                        open={open}
                        isLeader={isLeader}
                        opId={op.id}
                        canSwap={Boolean(mySlot) && !swaps.some((w) => w.from_id === viewer.id && w.to_id === s.member_id)}
                      />
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        {isLeader && op.status === "published" && !started ? (
          <section aria-labelledby="silent" className="space-y-5">
            <SectionHeading
              id="silent"
              n={next()}
              aside={
                open && silent.some((m) => !m.on_leave) ? (
                  <ActionForm action={nudgeOp} submitLabel="Remind them" buttonClassName="btn-ghost px-4 py-2 text-sm" className="!space-y-0" toast>
                    <input type="hidden" name="op_id" value={op.id} />
                  </ActionForm>
                ) : null
              }
            >
              Not answered <span className="text-muted">({silent.length})</span>
            </SectionHeading>
            {silent.length ? (
              <>
                <ul className="flex flex-wrap gap-2" aria-label="Members who haven't answered">
                  {silent.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/members/${m.id}`}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-sm hover:border-accent/60 ${m.on_leave ? "border-border text-muted" : "border-border"}`}
                      >
                        <span className="font-mono text-xs text-muted">{m.rank_code}</span> {m.callsign ?? m.discord_name}
                        {m.on_leave ? <span className="label-mono text-warn">Leave</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted">
                  Leaders only. &ldquo;Remind them&rdquo; sends an inbox notice to everyone here not on leave, at most every 6 hours.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">Everyone has answered.</p>
            )}
          </section>
        ) : null}

        {responses.length > 0 ? (
          <section aria-labelledby="responses" className="space-y-5">
            <SectionHeading id="responses" n={next()}>Not in a slot</SectionHeading>
            <Responses responses={responses} people={people} />
          </section>
        ) : null}

        {op.status === "completed" ? <Debrief op={op} viewer={viewer} people={people} now={now} n={next()} /> : null}
      </div>
    </>
  );
}

function YourSignup({
  opId,
  open,
  published,
  mySlot,
  myResponse,
  reservePosition,
  swaps,
  viewerId,
  slots,
  people,
}: {
  opId: number;
  open: boolean;
  published: boolean;
  mySlot: OpSlot | undefined;
  myResponse: "reserve" | "absent" | undefined;
  reservePosition: number | null;
  swaps: OpSwap[];
  viewerId: string;
  slots: OpSlot[];
  people: OpDetail["people"];
}) {
  if (!published) return null;
  const name = (id: string) => {
    const p = people.get(id);
    return p ? `${p.rank_code ?? ""} ${p.callsign ?? p.discord_name}`.trim() : "A member";
  };
  const slotOf = (id: string) => slots.find((s) => s.member_id === id);
  const status = mySlot
    ? `You're in ${mySlot.unit_label} as ${mySlot.role.name}.`
    : myResponse === "reserve"
      ? reservePosition
        ? `You're on the reserve list, number ${reservePosition} in line.`
        : "You're attending as reserve."
      : myResponse === "absent"
        ? "You've marked yourself absent."
        : "You haven't signed up yet.";
  return (
    <section className="space-y-5" aria-labelledby="your-signup">
      <SectionHeading id="your-signup" n={1}>Your sign-up</SectionHeading>
      <div className="relative flex flex-wrap items-center justify-between gap-4 rounded-sm border border-accent/40 bg-surface/50 p-5">
        <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden />
        <div className="flex items-center gap-4">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${mySlot ? "bg-ok" : myResponse === "reserve" ? "bg-warn" : "bg-muted"}`} aria-hidden />
          <div>
            <p className="text-lg">{status}</p>
            {mySlot ? <p className="label-mono mt-1 text-muted">{mySlot.unit_label} · {mySlot.role.code}</p> : null}
            {myResponse === "reserve" && open ? (
              <p className="mt-1 text-sm text-muted">If a slot you&apos;re qualified for opens, you&apos;ll be moved in and notified.</p>
            ) : null}
          </div>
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
          <p className="label-mono text-muted">Sign-up closed</p>
        )}
      </div>
      {mySlot?.role.loadout ? (
        <div className="rounded-sm border border-border bg-surface/40 p-5">
          <h3 className="label-mono text-muted">Your kit · {mySlot.role.name}</h3>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{mySlot.role.loadout}</p>
        </div>
      ) : null}
      {swaps.length ? (
        <ul className="space-y-2" aria-label="Slot swaps">
          {swaps.map((w) => {
            const incoming = w.to_id === viewerId;
            const other = incoming ? w.from_id : w.to_id;
            const theirs = slotOf(other);
            return (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-warn/40 bg-warn/5 px-5 py-3 text-sm">
                <p>
                  {incoming ? (
                    <>
                      <span className="font-medium">{name(other)}</span> wants to swap: you&apos;d take{" "}
                      {theirs ? `${theirs.role.name}, ${theirs.unit_label}` : "their slot"}.
                    </>
                  ) : (
                    <>
                      You asked <span className="font-medium">{name(other)}</span> to swap
                      {theirs ? ` for ${theirs.role.name}, ${theirs.unit_label}` : ""}. Waiting for an answer.
                    </>
                  )}
                </p>
                {open ? (
                  <div className="flex gap-2">
                    {incoming ? (
                      <ActionForm action={answerSwap} submitLabel="Accept swap" buttonClassName="btn-primary px-4 py-2 text-sm" className="!space-y-0" toast>
                        <input type="hidden" name="swap_id" value={w.id} />
                        <input type="hidden" name="accept" value="yes" />
                      </ActionForm>
                    ) : null}
                    <ActionForm
                      action={answerSwap}
                      submitLabel={incoming ? "Decline" : "Withdraw"}
                      buttonClassName="px-3 py-2 text-sm text-muted hover:text-text"
                      className="!space-y-0"
                      toast
                    >
                      <input type="hidden" name="swap_id" value={w.id} />
                      <input type="hidden" name="accept" value="no" />
                    </ActionForm>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

function SlotRow({
  slot,
  holder,
  viewerId,
  open,
  isLeader,
  canSwap,
  opId,
}: {
  opId: number;
  slot: OpSlot;
  holder: OpPerson | undefined;
  viewerId: string;
  open: boolean;
  isLeader: boolean;
  /** The viewer holds a slot and hasn't already asked this holder. */
  canSwap: boolean;
}) {
  const mine = slot.member_id === viewerId;
  const locked = slot.missing.length > 0;
  return (
    <li className={`flex min-h-12 items-center gap-3 py-2 text-sm sm:min-h-0 ${mine ? "stamp -mx-2 rounded-sm bg-accent/10 px-2" : ""}`}>
      <span
        title={slot.role.name}
        className={`w-12 shrink-0 font-mono text-xs ${slot.role.is_leader ? "text-accent" : "text-muted"}`}
      >
        {slot.role.code}
      </span>
      <span className="min-w-0 flex-1 truncate">
        {slot.member_id ? (
          <>
            {/* Named per member, so a swap glides each name to its new slot. */}
            <ViewTransition name={`holder-${slot.member_id}`} share="slot-holder" default="none">
              <Link href={`/members/${slot.member_id}`} className="inline-block hover:text-accent-hover">
                {holder ? `${holder.rank_code ?? ""} ${holder.callsign ?? holder.discord_name}`.trim() : "Member"}
              </Link>
            </ViewTransition>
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
      ) : slot.member_id && open && canSwap && !locked ? (
        <ActionForm
          action={requestSwap}
          submitLabel="Swap"
          buttonClassName="min-h-10 px-2 py-1 text-xs text-muted hover:text-accent sm:min-h-0"
          className="!space-y-0 shrink-0"
          toast
        >
          <input type="hidden" name="op_id" value={opId} />
          <input type="hidden" name="member_id" value={slot.member_id} />
        </ActionForm>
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
  const name = (id: string) => {
    const p = people.get(id);
    return p ? `${p.rank_code ?? ""} ${p.callsign ?? p.discord_name}`.trim() : "Member";
  };
  return (
    <div className="grid gap-px overflow-hidden rounded-sm border border-border bg-border sm:grid-cols-2">
      {(["reserve", "absent"] as const).map((r) => {
        const list = responses.filter((x) => x.response === r);
        return (
          <div key={r} className="bg-bg/80 p-5">
            <p className="flex items-baseline justify-between gap-2">
              <span className="label-mono text-text">{r === "reserve" ? "Reserve" : "Absent"}</span>
              <span className="font-display text-2xl font-bold text-accent">{list.length}</span>
            </p>
            <p className="mt-2 text-sm text-muted">{list.length ? list.map((x) => name(x.member_id)).join(", ") : "None"}</p>
          </div>
        );
      })}
    </div>
  );
}
