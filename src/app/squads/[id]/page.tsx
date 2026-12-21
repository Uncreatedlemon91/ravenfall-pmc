import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { LocalTime } from "@/components/local-time";
import type { CurrentProfile } from "@/lib/auth";
import { listOps } from "@/lib/ops";
import { allSlots, getOrbat, type OrbatUnit } from "@/lib/roster";
import { listSquads } from "@/lib/squads";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Squad" };

export default function SquadPage({ params }: PageProps<"/squads/[id]">) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <Link href="/squads" className="label-mono text-muted hover:text-text">← All squads</Link>
      <div className="mt-6">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/squads">
            {(viewer) => <Squad params={params} viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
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
  const [summary, { ops, now }, kudos] = await Promise.all([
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
  ]);
  const s = ((summary?.data ?? []) as { members: number; attended_30: number; counted_30: number; commendations_30: number }[])[0];
  const rate = s && s.counted_30 ? Math.round((s.attended_30 / s.counted_30) * 100) : null;
  const upcoming = ops
    .filter((o) => o.status === "published" && new Date(o.starts_at).getTime() > now)
    .map((o) => ({ op: o, ours: o.slots.filter((x) => x.member_id && members.has(x.member_id)).length }))
    .slice(0, 5);
  const holderName = new Map(allSlots(squad).flatMap((x) => (x.holder ? [[x.holder.id, `${x.holder.rank_code ?? ""} ${x.holder.callsign ?? x.holder.discord_name}`.trim()]] : [])));

  return (
    <div className="space-y-10">
      <header>
        <p className="font-mono text-sm text-accent">{squad.callsign}</p>
        <h1 className="display mt-1 text-4xl sm:text-5xl">{squad.name}</h1>
        {members.has(viewer.id) ? <p className="mt-2 text-sm text-ok">Your squad</p> : null}
      </header>

      <dl className="grid gap-4 sm:grid-cols-3">
        <Stat label="Members" value={String(s?.members ?? members.size)} />
        <Stat label="Attendance, 30 days" value={rate === null ? "—" : `${rate}%`} />
        <Stat label="Commendations, 30 days" value={String(s?.commendations_30 ?? 0)} />
      </dl>

      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
        <section aria-labelledby="roster">
          <h2 id="roster" className="display text-2xl">Roster</h2>
          <div className="mt-4 space-y-4">
            <UnitBlock unit={squad} viewerId={viewer.id} />
          </div>
        </section>

        <div className="space-y-8">
          <section aria-labelledby="upcoming">
            <h2 id="upcoming" className="display text-2xl">Upcoming ops</h2>
            {upcoming.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing scheduled.</p> : null}
            <ul className="mt-4 space-y-2">
              {upcoming.map(({ op, ours }) => (
                <li key={op.id}>
                  <Link href={`/ops/${op.id}`} className="card flex items-center justify-between gap-3 p-4 transition hover:border-accent/60">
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

          <section aria-labelledby="kudos">
            <h2 id="kudos" className="display text-2xl">Recent commendations</h2>
            {(kudos.data ?? []).length === 0 ? <p className="mt-3 text-sm text-muted">None yet.</p> : null}
            <ul className="mt-4 space-y-3 text-sm">
              {(kudos.data ?? []).map((k) => (
                <li key={k.id}>
                  <p><span className="text-accent" aria-hidden>★ </span><span className="font-medium">{holderName.get(k.to_id) ?? "Member"}</span>: &ldquo;{k.note}&rdquo;</p>
                  {k.op ? <Link href={`/ops/${k.op.id}`} className="text-xs text-muted hover:text-text">{k.op.name}</Link> : null}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-5">
      <dd className="font-display text-4xl font-bold leading-none">{value}</dd>
      <dt className="label-mono mt-2 text-muted">{label}</dt>
    </div>
  );
}

function UnitBlock({ unit, viewerId }: { unit: OrbatUnit; viewerId: string }) {
  return (
    <>
      {unit.slots.length ? (
        <div className="card p-4">
          <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">{unit.callsign ? `${unit.callsign} · ` : ""}{unit.name}</h3>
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
