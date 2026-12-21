import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LocalTime } from "@/components/local-time";
import { StatusBadge } from "@/components/status-badge";
import { labelFor, preferredRoles, regions, type ApplicationStatus } from "@/lib/applications";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../guard";

export const metadata: Metadata = { title: "Applications" };

const tabs: ApplicationStatus[] = ["pending", "approved", "denied", "withdrawn"];

export default function ApplicationsPage({ searchParams }: PageProps<"/admin/applications">) {
  return (
    <Suspense fallback={<div className="card h-64 animate-pulse" />}>
      <RequireTier min="leader" next="/admin/applications">
        {() => <ApplicationsList searchParams={searchParams} />}
      </RequireTier>
    </Suspense>
  );
}

type Row = {
  id: number;
  status: ApplicationStatus;
  created_at: string;
  answers: { ign?: string; region?: string; preferred_role?: string };
  applicant: { discord_name: string; avatar_url: string | null } | null;
};

async function ApplicationsList({ searchParams }: Pick<PageProps<"/admin/applications">, "searchParams">) {
  const params = await searchParams;
  const status = tabs.includes(params.status as ApplicationStatus) ? (params.status as ApplicationStatus) : "pending";

  const supabase = (await createClient())!;
  const [{ data: rows, error }, { data: all }] = await Promise.all([
    supabase
      .from("applications")
      .select("id, status, created_at, answers, applicant:profiles!applications_applicant_id_fkey(discord_name, avatar_url)")
      .eq("status", status)
      .order("created_at", { ascending: status === "pending" })
      .limit(100)
      .overrideTypes<Row[], { merge: false }>(),
    supabase.from("applications").select("status"),
  ]);
  const counts = Object.fromEntries(tabs.map((t) => [t, (all ?? []).filter((a) => a.status === t).length]));

  return (
    <div>
      <div className="flex flex-wrap border-y border-border" role="tablist" aria-label="Application status">
        {tabs.map((t, i) => (
          <Link
            key={t}
            href={`/admin/applications?status=${t}`}
            role="tab"
            aria-selected={t === status}
            className={`group relative flex-1 py-3 transition-colors sm:flex-none sm:pr-10 ${i ? "border-l border-border pl-5" : ""} ${
              t === status ? "text-text" : "text-muted hover:text-text"
            }`}
          >
            <span className={`label-mono block ${t === status ? "text-accent" : ""}`}>{t}</span>
            <span className="mt-1 block font-display text-2xl font-semibold leading-none">{counts[t]}</span>
            <span
              aria-hidden
              className={`absolute bottom-0 left-0 h-0.5 bg-accent transition-all ${i ? "left-5" : ""} ${t === status ? "right-10 opacity-100" : "right-full opacity-0"}`}
            />
          </Link>
        ))}
      </div>

      {error ? <p className="mt-6 text-accent-hover">Could not load applications: {error.message}</p> : null}

      {rows && rows.length > 0 ? (
        <div className="mt-6 overflow-x-auto rounded-sm border border-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface/70 font-mono text-xs uppercase tracking-[0.15em] text-muted">
              <tr>
                <th className="px-4 py-3 font-normal">Applicant</th>
                <th className="px-4 py-3 font-normal">In-game name</th>
                <th className="px-4 py-3 font-normal">Region</th>
                <th className="px-4 py-3 font-normal">Prefers</th>
                <th className="px-4 py-3 font-normal">Submitted</th>
                <th className="px-4 py-3 font-normal">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((r) => (
                <tr key={r.id} className="transition-colors hover:bg-surface/40">
                  <td className="px-4 py-3">
                    <Link href={`/admin/applications/${r.id}`} className="flex items-center gap-3 hover:text-accent-hover">
                      {r.applicant?.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Discord avatar
                        <img src={r.applicant.avatar_url} alt="" className="h-7 w-7 rounded-sm" />
                      ) : (
                        <span className="h-7 w-7 rounded-sm bg-surface-2" aria-hidden />
                      )}
                      {r.applicant?.discord_name ?? "Unknown"}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono">{r.answers.ign ?? "—"}</td>
                  <td className="px-4 py-3 text-muted">{labelFor(regions, r.answers.region)}</td>
                  <td className="px-4 py-3 text-muted">{labelFor(preferredRoles, r.answers.preferred_role)}</td>
                  <td className="px-4 py-3 text-muted"><LocalTime iso={r.created_at} withZone={false} /></td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-6 rounded-sm border border-dashed border-border p-8 text-center text-muted">No {status} applications.</p>
      )}
    </div>
  );
}
