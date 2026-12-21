import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { decideProposal } from "@/app/admin/actions";
import { ActionForm } from "@/components/action-form";
import { LocalTime } from "@/components/local-time";
import { Ribbon } from "@/components/ribbon";
import { ConsoleBar, SectionHeading } from "@/components/section-heading";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "Approvals" };

export default function ApprovalsPage() {
  return (
    <Suspense fallback={<div className="card h-64 animate-pulse" />}>
      <RequireTier min="leader" next="/admin/approvals">
        {(viewer) => <Approvals viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

type Person = { id: string; callsign: string | null; discord_name: string; rank: { code: string } | null } | null;
type QualRow = { id: number; created_at: string; member: Person; proposer: Person; qualification: { code: string; name: string } };
type AwardRow = { id: number; created_at: string; citation: string | null; member: Person; proposer: Person; award: { name: string; ribbon_colors: string[] } };
type PromoRow = {
  id: number;
  created_at: string;
  member: Person;
  proposer: Person;
  from_rank: { code: string } | null;
  to_rank: { id: number; code: string; name: string };
};

const person = "id, callsign, discord_name, rank:ranks(code)";

async function Approvals({ viewer }: { viewer: CurrentProfile }) {
  const supabase = (await createClient())!;
  const [quals, awards, promos, rankReqs, held] = await Promise.all([
    supabase
      .from("member_quals")
      .select(`id, created_at, member:profiles!member_quals_member_id_fkey(${person}), proposer:profiles!member_quals_proposed_by_fkey(${person}), qualification:qualifications(code, name)`)
      .eq("status", "proposed")
      .order("created_at")
      .overrideTypes<QualRow[], { merge: false }>(),
    supabase
      .from("member_awards")
      .select(`id, created_at, citation, member:profiles!member_awards_member_id_fkey(${person}), proposer:profiles!member_awards_proposed_by_fkey(${person}), award:awards(name, ribbon_colors)`)
      .eq("status", "proposed")
      .order("created_at")
      .overrideTypes<AwardRow[], { merge: false }>(),
    supabase
      .from("promotions")
      .select(`id, created_at, member:profiles!promotions_member_id_fkey(${person}), proposer:profiles!promotions_proposed_by_fkey(${person}), from_rank:ranks!promotions_from_rank_id_fkey(code), to_rank:ranks!promotions_to_rank_id_fkey(id, code, name)`)
      .eq("status", "proposed")
      .order("created_at")
      .overrideTypes<PromoRow[], { merge: false }>(),
    supabase.from("rank_requirements").select("rank_id, qualification:qualifications(code)"),
    supabase.from("member_quals").select("member_id, qualification:qualifications(code)").eq("status", "approved"),
  ]);
  const err = quals.error ?? awards.error ?? promos.error;
  if (err) return <p className="text-accent-hover">Could not load proposals: {err.message}</p>;

  const reqByRank = new Map<number, string[]>();
  for (const r of (rankReqs.data ?? []) as unknown as { rank_id: number; qualification: { code: string } }[]) {
    reqByRank.set(r.rank_id, [...(reqByRank.get(r.rank_id) ?? []), r.qualification.code]);
  }
  const heldBy = new Map<string, Set<string>>();
  for (const q of (held.data ?? []) as unknown as { member_id: string; qualification: { code: string } }[]) {
    if (!heldBy.has(q.member_id)) heldBy.set(q.member_id, new Set());
    heldBy.get(q.member_id)!.add(q.qualification.code);
  }

  const isAdmin = hasTier(viewer, "admin");
  const total = (quals.data?.length ?? 0) + (awards.data?.length ?? 0) + (promos.data?.length ?? 0);
  // Number only the groups shown.
  const shown = [quals.data?.length, awards.data?.length, promos.data?.length].map((c) => (c ? 1 : 0));
  const nth = (i: number) => shown.slice(0, i + 1).reduce<number>((a, b) => a + b, 0);

  return (
    <div className="space-y-8">
      <ConsoleBar>
        {isAdmin
          ? "Leaders propose qualifications, awards and promotions from a member's record. Approve or reject them here."
          : "Proposals waiting for an admin. Make new ones from a member's record."}
      </ConsoleBar>

      {total === 0 ? <Clear>Nothing waiting. All proposals have been decided.</Clear> : null}

      <Group n={nth(0)} title="Qualifications" count={quals.data?.length ?? 0}>
        {(quals.data ?? []).map((q) => (
          <Item key={q.id} kind="qual" id={q.id} isAdmin={isAdmin} member={q.member} proposer={q.proposer} at={q.created_at}>
            <span className="font-mono text-accent">{q.qualification.code}</span> {q.qualification.name}
          </Item>
        ))}
      </Group>

      <Group n={nth(1)} title="Awards" count={awards.data?.length ?? 0}>
        {(awards.data ?? []).map((a) => (
          <Item key={a.id} kind="award" id={a.id} isAdmin={isAdmin} member={a.member} proposer={a.proposer} at={a.created_at}>
            <span className="inline-flex items-center gap-2">
              <Ribbon colors={a.award.ribbon_colors} title={a.award.name} />
              {a.award.name}
            </span>
            {a.citation ? <span className="mt-1 block text-xs italic text-muted">“{a.citation}”</span> : null}
          </Item>
        ))}
      </Group>

      <Group n={nth(2)} title="Promotions" count={promos.data?.length ?? 0}>
        {(promos.data ?? []).map((p) => {
          const missing = (reqByRank.get(p.to_rank.id) ?? []).filter((c) => !heldBy.get(p.member?.id ?? "")?.has(c));
          const stale = p.from_rank?.code !== p.member?.rank?.code;
          return (
            <Item key={p.id} kind="promotion" id={p.id} isAdmin={isAdmin} member={p.member} proposer={p.proposer} at={p.created_at} blocked={missing.length > 0 || stale}>
              <span className="font-mono">{p.from_rank?.code ?? "—"}</span> → <span className="font-mono text-accent">{p.to_rank.code}</span> {p.to_rank.name}
              {missing.length > 0 ? <span className="mt-1 block text-xs text-warn">Needs {missing.join(", ")} first</span> : null}
              {stale ? <span className="mt-1 block text-xs text-warn">Rank has changed since this was proposed</span> : null}
            </Item>
          );
        })}
      </Group>
    </div>
  );
}

function Group({ n, title, count, children }: { n: number; title: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <section>
      <SectionHeading n={n}>
        {title} <span className="text-muted">({count})</span>
      </SectionHeading>
      <ul className="mt-4 space-y-2">{children}</ul>
    </section>
  );
}

function Clear({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-3 rounded-sm border border-ok/30 bg-ok/5 px-4 py-3 text-sm">
      <span className="text-ok" aria-hidden>✓</span>
      {children}
    </p>
  );
}

function name(p: Person) {
  return p ? `${p.rank?.code ?? ""} ${p.callsign ?? p.discord_name}`.trim() : "—";
}

function Item({
  kind,
  id,
  isAdmin,
  member,
  proposer,
  at,
  blocked = false,
  children,
}: {
  kind: "qual" | "award" | "promotion";
  id: number;
  isAdmin: boolean;
  member: Person;
  proposer: Person;
  at: string;
  blocked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-4 rounded-sm border border-border bg-surface/50 p-4 text-sm transition-colors hover:border-muted/60">
      <div className="min-w-48 flex-1">
        {member ? (
          <Link href={`/members/${member.id}`} className="font-medium hover:text-accent-hover">
            {name(member)}
          </Link>
        ) : null}
        <div className="mt-1">{children}</div>
        <p className="mt-1 text-xs text-muted">
          Proposed by {name(proposer)} · <LocalTime iso={at} dateOnly />
        </p>
      </div>
      {isAdmin ? (
        <div className="flex gap-2">
          <ActionForm action={decideProposal} submitLabel="Approve" buttonClassName={`btn-primary px-4 py-2 ${blocked ? "opacity-50" : ""}`} className="!space-y-0">
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="approve" />
          </ActionForm>
          <ActionForm action={decideProposal} submitLabel="Reject" className="!space-y-0">
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="reject" />
          </ActionForm>
        </div>
      ) : (
        <span className="font-mono text-[10px] uppercase tracking-widest text-warn">Pending</span>
      )}
    </li>
  );
}
