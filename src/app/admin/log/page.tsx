import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LocalTime } from "@/components/local-time";
import { ConsoleBar } from "@/components/section-heading";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "Change log" };

export default function LogPage({ searchParams }: PageProps<"/admin/log">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <RequireTier min="admin" next="/admin/log">
        {() => <Log searchParams={searchParams} />}
      </RequireTier>
    </Suspense>
  );
}

type Entry = { id: number; actor_id: string | null; action: string; target: string | null; details: Record<string, unknown> | null; created_at: string };

// Plain words for each logged action; anything new falls back to its code.
const words: Record<string, string> = {
  "member.admin": "changed tier or status",
  "member.status": "changed status",
  "member.mentor": "set a mentor",
  "slot.assign": "changed an ORBAT slot",
  "promotion.proposed": "proposed a rank change",
  "promotion.approved": "approved a rank change",
  "qual.revoked": "revoked a qualification",
  "op.create": "created an op",
  "op.status": "changed an op's status",
  "op.duplicate": "duplicated an op",
  "op.nudge": "reminded members to answer",
  "op.slot_override": "put a member in an op slot without its qualifications",
  "rank.change": "changed the rank of",
  "op.attendance_complete": "completed attendance",
  "training.create": "created a training",
  "quiz.passed": "passed a quiz",
  "request.opened": "opened a request",
};
const describe = (a: string) => words[a] ?? (a.startsWith("qual.") ? `qualification ${a.slice(5)}` : a.startsWith("award.") ? `award ${a.slice(6)}` : a.startsWith("request.") ? `request ${a.slice(8)}` : a);

const PAGE = 100;
const uuid = /^[0-9a-f-]{36}$/i;

async function Log({ searchParams }: { searchParams: PageProps<"/admin/log">["searchParams"] }) {
  const sp = await searchParams;
  const filter = typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "";
  const before = Number(sp.before) || 0;
  const supabase = (await createClient())!;
  let query = supabase.from("audit_log").select("id, actor_id, action, target, details, created_at").order("id", { ascending: false }).limit(PAGE);
  if (before) query = query.lt("id", before);
  if (filter) query = query.ilike("action", `${filter.replace(/[%_]/g, "")}%`);
  const [{ data, error }, roster, ops] = await Promise.all([
    query.overrideTypes<Entry[], { merge: false }>(),
    supabase.from("profiles").select("id, callsign, discord_name"),
    supabase.from("operations").select("id, name"),
  ]);
  if (error) return <p className="text-accent-hover">Could not load the log: {error.message}</p>;
  const people = new Map(((roster.data ?? []) as { id: string; callsign: string | null; discord_name: string }[]).map((p) => [p.id, p.callsign ?? p.discord_name]));
  const opName = new Map(((ops.data ?? []) as { id: number; name: string }[]).map((o) => [String(o.id), o.name]));
  const entries = data ?? [];

  const target = (e: Entry) => {
    if (!e.target) return null;
    if (uuid.test(e.target)) {
      return people.has(e.target) ? (
        <Link href={`/members/${e.target}`} className="hover:text-accent-hover">{people.get(e.target)}</Link>
      ) : (
        "a former member"
      );
    }
    if ((e.action.startsWith("op.") || e.action.startsWith("training.")) && opName.has(e.target)) {
      return <Link href={`/ops/${e.target}`} className="hover:text-accent-hover">{opName.get(e.target)}</Link>;
    }
    return <span className="font-mono text-xs">{e.target}</span>;
  };
  const filters = ["", "member", "promotion", "qual", "award", "slot", "op", "request"];

  return (
    <div className="space-y-6">
      <ConsoleBar>Admins only. Newest first, {PAGE} at a time.</ConsoleBar>
      <nav aria-label="Filter the log" className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <Link
            key={f || "all"}
            href={f ? `/admin/log?q=${f}` : "/admin/log"}
            aria-current={f === filter ? "page" : undefined}
            className="rounded-sm border border-border px-3 py-1 text-sm text-muted hover:text-text aria-[current=page]:border-accent aria-[current=page]:text-accent"
          >
            {f ? f[0].toUpperCase() + f.slice(1) : "All"}
          </Link>
        ))}
      </nav>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">Nothing logged{filter ? " for this filter" : ""}.</p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-sm border border-border">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <span className="w-36 shrink-0 font-mono text-xs text-muted"><LocalTime iso={e.created_at} withZone={false} /></span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{e.actor_id ? (people.get(e.actor_id) ?? "A former member") : "System"}</span> {describe(e.action)}
                {e.target ? <> · {target(e)}</> : null}
                {e.details && Object.keys(e.details).length ? (
                  <span className="ml-2 font-mono text-xs text-muted">
                    {Object.entries(e.details)
                      .slice(0, 4)
                      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                      .join(" · ")}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {entries.length === PAGE ? (
        <Link href={`/admin/log?${new URLSearchParams({ ...(filter ? { q: filter } : {}), before: String(entries[entries.length - 1].id) })}`} className="btn-ghost inline-block px-4 py-2">
          Older →
        </Link>
      ) : null}
    </div>
  );
}
