"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
import { inputClass } from "@/components/action-form";

export type DirectoryRow = {
  id: string;
  callsign: string | null;
  discord_name: string;
  avatar_url: string | null;
  status: "active" | "loa" | "reserve" | "discharged";
  joined_at: string | null;
  rank: { code: string; name: string } | null;
  slot: { label: string; roleCode: string; squad: string } | null;
  quals: string[];
};

const statusStyle = { active: "text-ok", loa: "text-warn", reserve: "text-muted", discharged: "text-muted" } as const;
const statusText = { active: "Active", loa: "LOA", reserve: "Reserve", discharged: "Discharged" } as const;

/** The member directory with search and squad, qualification and status filters. */
export function MemberDirectory({ current, former }: { current: DirectoryRow[]; former: DirectoryRow[] }) {
  const [query, setQuery] = useState("");
  const [squad, setSquad] = useState("");
  const [qual, setQual] = useState("");
  const [status, setStatus] = useState("");
  const q = useDeferredValue(query.trim().toLowerCase());

  const squads = [...new Set(current.flatMap((m) => (m.slot ? [m.slot.squad] : [])))].sort();
  const quals = [...new Set(current.flatMap((m) => m.quals))].sort();
  const filtering = Boolean(q || squad || qual || status);
  const match = (m: DirectoryRow) =>
    (!q || [m.callsign, m.discord_name, m.rank?.code, m.slot?.roleCode].some((v) => v?.toLowerCase().includes(q))) &&
    (!squad || (squad === "-" ? !m.slot : m.slot?.squad === squad)) &&
    (!qual || m.quals.includes(qual)) &&
    (!status || m.status === status);
  const shown = current.filter(match);

  return (
    <div className="space-y-6">
      <div role="search" className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search callsign, Discord name, rank or role"
          aria-label="Search members"
          className={inputClass}
        />
        <select value={squad} onChange={(e) => setSquad(e.target.value)} aria-label="Squad" className={inputClass}>
          <option value="">All elements</option>
          {squads.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
          <option value="-">Unassigned</option>
        </select>
        <select value={qual} onChange={(e) => setQual(e.target.value)} aria-label="Qualification" className={inputClass}>
          <option value="">Any qualification</option>
          {quals.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={inputClass}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="loa">On leave</option>
          <option value="reserve">Reserve</option>
        </select>
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {filtering ? `${shown.length} of ${current.length} members` : `${current.length} members`}
        {filtering ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSquad("");
              setQual("");
              setStatus("");
            }}
            className="ml-3 text-accent hover:text-accent-hover"
          >
            Clear filters
          </button>
        ) : null}
      </p>

      <MemberTable members={shown} empty={filtering ? "No members match those filters." : "No members yet."} />

      {former.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.18em] text-muted hover:text-text">
            Former members ({former.length})
          </summary>
          <div className="mt-4">
            <MemberTable members={former} empty="" />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function MemberTable({ members, empty }: { members: DirectoryRow[]; empty: string }) {
  if (members.length === 0) return <div className="card p-8 text-center text-muted">{empty}</div>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border font-mono text-xs uppercase tracking-[0.15em] text-muted">
          <tr>
            <th className="px-4 py-3 font-normal">Rank</th>
            <th className="px-4 py-3 font-normal">Callsign</th>
            <th className="hidden px-4 py-3 font-normal sm:table-cell">Slot</th>
            <th className="px-4 py-3 font-normal">Status</th>
            <th className="hidden px-4 py-3 font-normal md:table-cell">Joined</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {members.map((m) => (
            <tr key={m.id} className="transition-colors hover:bg-surface-2">
              <td className="px-4 py-3">
                <span className="flex items-center gap-2">
                  <RankInsignia code={m.rank?.code} name={m.rank?.name} size={18} />
                  <span className="font-mono text-xs text-accent">{m.rank?.code ?? "—"}</span>
                </span>
              </td>
              <td className="px-4 py-3">
                <Link href={`/members/${m.id}`} className="flex items-center gap-3 hover:text-accent-hover">
                  {m.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Discord avatar
                    <img src={m.avatar_url} alt="" className="h-7 w-7 rounded-full" />
                  ) : (
                    <span className="h-7 w-7 shrink-0 rounded-full bg-surface-2" aria-hidden />
                  )}
                  <span>
                    {m.callsign ?? m.discord_name}
                    {m.callsign ? <span className="block text-xs text-muted">{m.discord_name}</span> : null}
                    {m.slot ? (
                      <span className="block font-mono text-xs text-muted sm:hidden">
                        {m.slot.label} <span className="text-accent">{m.slot.roleCode}</span>
                      </span>
                    ) : null}
                  </span>
                </Link>
              </td>
              <td className="hidden px-4 py-3 font-mono text-xs sm:table-cell">
                {m.slot ? (
                  <>
                    {m.slot.label} <span className="text-accent">{m.slot.roleCode}</span>
                  </>
                ) : (
                  <span className="text-muted">Unassigned</span>
                )}
              </td>
              <td className={`px-4 py-3 ${statusStyle[m.status]}`}>{statusText[m.status]}</td>
              <td className="hidden px-4 py-3 text-muted md:table-cell">
                {m.joined_at ? <LocalTime iso={m.joined_at} withZone={false} dateOnly /> : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
