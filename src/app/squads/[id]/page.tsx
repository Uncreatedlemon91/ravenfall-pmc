import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { deleteSquadNote, postSquadNote } from "@/app/squads/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { SectionHeading } from "@/components/section-heading";
import { AvailabilityHeatmap } from "@/components/week-grid";
import { pageArt } from "@/content/nav";
import { LocalTime } from "@/components/local-time";
import type { CurrentProfile } from "@/lib/auth";
import { channelFor } from "@/lib/comms";
import { listOps } from "@/lib/ops";
import { allSlots, getOrbat, type OrbatUnit } from "@/lib/roster";
import { listSquads } from "@/lib/squads";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Squad" };

export default function SquadPage({ params }: PageProps<"/squads/[id]">) {
  return (
    <Suspense fallback={<BannerSkeleton wide />}>
      <RequireTier min="member" next="/squads">
        {(viewer) => <Squad params={params} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

async function Squad({ params, viewer }: { params: PageProps<"/squads/[id]">["params"]; viewer: CurrentProfile }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const orbat = await getOrbat();
  const squad = orbat ? listSquads(orbat).find((s) => s.id === id) : undefined;
  if (!squad) notFound();

  const members = new Set(allSlots(squad).flatMap((s) => (s.holder ? [s.holder.id] : [])));
  const supabase = await createClient();
  type Note = { id: number; body: string; created_at: string; author: { id: string; callsign: string | null; discord_name: string } | null };
  const [summary, { ops, now }, kudos, notes, availability, canManage, channel] = await Promise.all([
    supabase?.rpc("squad_summary", { p_unit_id: id }),
    listOps(),
    members.size && supabase
      ? supabase
          .from("commendations")
          .select("id, to_id, note, created_at, op:operations(id, name)")
          .in("to_id", [...members])
          .order("created_at", { ascending: false })
          .limit(6)
          .overrideTypes<{ id: number; to_id: string; note: string; created_at: string; op: { id: number; name: string } | null }[], { merge: false }>()
      : Promise.resolve({ data: [] as { id: number; to_id: string; note: string; created_at: string; op: { id: number; name: string } | null }[] }),
    supabase
      ? supabase
          .from("squad_notes")
          .select("id, body, created_at, author:profiles(id, callsign, discord_name)")
          .eq("unit_id", id)
          .order("created_at", { ascending: false })
          .limit(10)
          .overrideTypes<Note[], { merge: false }>()
      : Promise.resolve({ data: [] as Note[] }),
    supabase?.rpc("squad_availability", { p_unit_id: id }),
    supabase?.rpc("can_manage_unit", { p_unit_id: id }),
    channelFor({ unit_id: id }),
  ]);
  const hours = (availability?.data ?? []) as { hour: number; members: number; reporting: number }[];
  const counts = Array.from({ length: 168 }, (_, h) => hours.find((x) => x.hour === h)?.members ?? 0);
  const reporting = hours[0]?.reporting ?? 0;
  const leader = squad.slots.find((x) => x.isLeader && x.holder)?.holder;
  const s = ((summary?.data ?? []) as { members: number; attended_30: number; counted_30: number; commendations_30: number }[])[0];
  const rate = s && s.counted_30 ? Math.round((s.attended_30 / s.counted_30) * 100) : null;
  const upcoming = ops
    .filter((o) => o.status === "published" && new Date(o.starts_at).getTime() > now)
    .map((o) => ({ op: o, ours: o.slots.filter((x) => x.member_id && members.has(x.member_id)).length }))
    .slice(0, 5);
  const holderName = new Map(allSlots(squad).flatMap((x) => (x.holder ? [[x.holder.id, `${x.holder.rank_code ?? ""} ${x.holder.callsign ?? x.holder.discord_name}`.trim()]] : [])));

  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.squads)}
        eyebrow={<>Field · Squad {squad.callsign}</>}
        title={squad.name}
        back={{ href: "/squads", label: "All squads" }}
        aside={
          members.has(viewer.id) || channel ? (
            <span className="flex flex-wrap items-center gap-2">
              {members.has(viewer.id) ? <span className="label-mono rounded-sm border border-ok/50 bg-bg/60 px-2.5 py-1 text-ok">Your squad</span> : null}
              {channel ? (
                <Link href={`/comms/${channel.id}`} className="btn-ghost px-3 py-1.5 text-xs">
                  Squad channel{channel.unread ? <span className="ml-2 rounded-sm bg-accent px-1.5 py-px font-mono text-[10px] text-bg">{channel.unread}</span> : null}
                </Link>
              ) : null}
            </span>
          ) : null
        }
        stats={[
          {
            label: "Squad leader",
            value: leader ? (
              <Link href={`/members/${leader.id}`} className="hover:text-accent-hover">
                {`${leader.rank_code ?? ""} ${leader.callsign ?? leader.discord_name}`.trim()}
              </Link>
            ) : (
              "Open"
            ),
          },
          { label: "Members", value: s?.members ?? members.size },
          { label: "Attendance, 30 days", value: rate === null ? "—" : `${rate}%` },
          { label: "Commendations, 30 days", value: s?.commendations_30 ?? 0 },
        ]}
      />
      <div className="mx-auto max-w-6xl space-y-12 px-5 py-12">
        <div className="grid gap-x-8 gap-y-12 lg:grid-cols-[1.3fr_1fr]">
          <section aria-labelledby="roster" className="space-y-5">
            <SectionHeading id="roster" n={1}>Roster</SectionHeading>
            <div className="space-y-4">
              <UnitBlock unit={squad} viewerId={viewer.id} />
            </div>
          </section>

          <div className="space-y-12">
            <section aria-labelledby="notes" className="space-y-5">
              <SectionHeading id="notes" n={2}>Squad notes</SectionHeading>
              {canManage?.data === true ? (
                <ActionForm action={postSquadNote} submitLabel="Post to squad" buttonClassName="btn-primary px-4 py-2 text-sm" toast>
                  <input type="hidden" name="unit_id" value={squad.id} />
                  <textarea
                    name="body"
                    rows={3}
                    minLength={2}
                    maxLength={1000}
                    required
                    aria-label="Note to the squad"
                    placeholder="Practice tonight 2000, bring the new loadouts…"
                    className={inputClass}
                  />
                </ActionForm>
              ) : null}
              {(notes.data ?? []).length === 0 ? (
                <p className="text-sm text-muted">No notes yet. The squad&apos;s leaders post plans and reminders here.</p>
              ) : (
                <ul className="space-y-3">
                  {(notes.data ?? []).map((n) => (
                    <li key={n.id} className="relative rounded-sm border border-border bg-surface/40 p-4 pl-5">
                      <span className="absolute inset-y-0 left-0 w-0.5 bg-accent/60" aria-hidden />
                      <p className="whitespace-pre-line text-sm leading-relaxed">{n.body}</p>
                      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted">
                        <span>
                          {n.author ? n.author.callsign ?? n.author.discord_name : "Former member"} · <LocalTime iso={n.created_at} withZone={false} />
                        </span>
                        {canManage?.data === true ? (
                          <ActionForm action={deleteSquadNote} submitLabel="Remove" buttonClassName="text-xs text-muted hover:text-accent-hover" className="!space-y-0" confirmMessage="Remove this note?" toast>
                            <input type="hidden" name="note_id" value={n.id} />
                          </ActionForm>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="upcoming" className="space-y-5">
              <SectionHeading id="upcoming" n={3}>Upcoming ops</SectionHeading>
              {upcoming.length === 0 ? <p className="text-sm text-muted">Nothing scheduled.</p> : null}
              <ul className="space-y-2">
                {upcoming.map(({ op, ours }) => (
                  <li key={op.id}>
                    <Link data-reveal href={`/ops/${op.id}`} className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-sm border border-border bg-surface/40 p-4 transition-colors hover:border-muted/60">
                      <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-500 group-hover:scale-x-100" />
                      <span>
                        <span className="font-medium">{op.name}</span>
                        <span className="block font-mono text-xs text-muted"><LocalTime iso={op.starts_at} /></span>
                      </span>
                      <span className="shrink-0 text-right font-mono text-xs">
                        <span className={ours ? "text-ok" : "text-muted"}>{ours}</span>
                        <span className="text-muted">/{members.size} signed up</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        <section aria-labelledby="when" className="space-y-5">
          <SectionHeading
            id="when"
            n={4}
            aside={<Link href="/me#availability" className="text-sm text-accent hover:text-accent-hover">Set your hours →</Link>}
          >
            When the squad can play
          </SectionHeading>
          {reporting ? (
            <AvailabilityHeatmap counts={counts} total={reporting} />
          ) : (
            <p className="text-sm text-muted">Nobody in the squad has set their hours yet.</p>
          )}
        </section>

        <section aria-labelledby="kudos" className="space-y-5">
          <SectionHeading id="kudos" n={5}>Recent commendations</SectionHeading>
          {(kudos.data ?? []).length === 0 ? <p className="text-sm text-muted">None yet.</p> : null}
          <ul className="grid gap-3 text-sm md:grid-cols-2">
            {(kudos.data ?? []).map((k) => (
              <li key={k.id} className="rounded-sm border border-border bg-surface/40 p-4">
                <p><span className="text-accent" aria-hidden>★ </span><span className="font-medium">{holderName.get(k.to_id) ?? "Member"}</span>: &ldquo;{k.note}&rdquo;</p>
                {k.op ? <Link href={`/ops/${k.op.id}`} className="mt-1 inline-block text-xs text-muted hover:text-text">{k.op.name}</Link> : null}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function UnitBlock({ unit, viewerId }: { unit: OrbatUnit; viewerId: string }) {
  return (
    <>
      {unit.slots.length ? (
        <div className="rounded-sm border border-border bg-surface/40 p-4">
          <h3 className="label-mono text-muted">{unit.callsign ? `${unit.callsign} · ` : ""}{unit.name}</h3>
          <ul className="mt-2 divide-y divide-border/60">
            {unit.slots.map((s) => (
              <li key={s.id} className={`flex items-center gap-3 py-2 text-sm ${s.holder?.id === viewerId ? "-mx-2 rounded-sm bg-accent/10 px-2" : ""}`}>
                <span className={`w-12 shrink-0 font-mono text-xs ${s.isLeader ? "text-accent" : "text-muted"}`} title={s.roleName}>{s.roleCode}</span>
                {s.holder ? (
                  <Link href={`/members/${s.holder.id}`} className="min-w-0 flex-1 truncate hover:text-accent-hover">
                    {s.holder.rank_code} {s.holder.callsign ?? s.holder.discord_name}
                    {s.holder.status === "loa" ? <span className="ml-2 text-xs text-warn">LOA</span> : null}
                  </Link>
                ) : (
                  <span className="flex-1 italic text-muted/70">{s.title ?? s.roleName} · open</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {unit.children.map((c) => (
        <UnitBlock key={c.id} unit={c} viewerId={viewerId} />
      ))}
    </>
  );
}
