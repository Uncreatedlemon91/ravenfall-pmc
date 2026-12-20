import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
import { listMembers } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";

export const metadata: Metadata = { title: "Members" };

const statusStyle = { active: "text-ok", loa: "text-warn", reserve: "text-muted", discharged: "text-muted" } as const;
const statusText = { active: "Active", loa: "LOA", reserve: "Reserve", discharged: "Discharged" } as const;

export default function MembersPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <p className="eyebrow">Personnel</p>
      <h1 className="display mt-3 text-4xl sm:text-5xl">Members</h1>
      <div className="mt-10">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/members">
            {() => <Directory />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function Directory() {
  const [members, orbat] = await Promise.all([listMembers(), getOrbat()]);
  const slots = orbat ? slotIndex(orbat).byMember : new Map();
  const current = members.filter((m) => m.status !== "discharged");
  const former = members.filter((m) => m.status === "discharged");

  return (
    <div className="space-y-10">
      <MemberTable members={current} slots={slots} />
      {former.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.18em] text-muted hover:text-text">
            Former members ({former.length})
          </summary>
          <div className="mt-4">
            <MemberTable members={former} slots={slots} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function MemberTable({
  members,
  slots,
}: {
  members: Awaited<ReturnType<typeof listMembers>>;
  slots: Map<string, { label: string; slot: { roleCode: string } }>;
}) {
  if (members.length === 0) return <div className="card p-8 text-center text-muted">No members yet.</div>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border font-mono text-xs uppercase tracking-[0.15em] text-muted">
          <tr>
            <th className="px-4 py-3 font-normal">Rank</th>
            <th className="px-4 py-3 font-normal">Callsign</th>
            <th className="px-4 py-3 font-normal">Slot</th>
            <th className="px-4 py-3 font-normal">Status</th>
            <th className="px-4 py-3 font-normal">Joined</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {members.map((m) => {
            const slot = slots.get(m.id);
            return (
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
                      <span className="h-7 w-7 rounded-full bg-surface-2" aria-hidden />
                    )}
                    <span>
                      {m.callsign ?? m.discord_name}
                      {m.callsign ? <span className="block text-xs text-muted">{m.discord_name}</span> : null}
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono text-xs">
                  {slot ? (
                    <>
                      {slot.label} <span className="text-accent">{slot.slot.roleCode}</span>
                    </>
                  ) : (
                    <span className="text-muted">Unassigned</span>
                  )}
                </td>
                <td className={`px-4 py-3 ${statusStyle[m.status]}`}>{statusText[m.status]}</td>
                <td className="px-4 py-3 text-muted">
                  {m.joined_at ? <LocalTime iso={m.joined_at} withZone={false} dateOnly /> : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
