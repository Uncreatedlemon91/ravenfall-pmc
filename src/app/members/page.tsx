import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { listMembers } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";
import { MemberDirectory, type DirectoryRow } from "./member-directory";

export const metadata: Metadata = { title: "Members" };

export default function MembersPage() {
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.members)}
        eyebrow="Unit · Personnel"
        title="Members"
        aside={<Link href="/squads" className="btn-ghost bg-bg/60 px-4 py-2">Squads</Link>}
      >
        <p className="text-lg text-muted">Everyone in Ravenfall: rank, slot and qualifications.</p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/members">
            {() => <Directory />}
          </RequireTier>
        </Suspense>
      </div>
    </>
  );
}

async function Directory() {
  const supabase = await createClient();
  const [members, orbat, quals] = await Promise.all([
    listMembers(),
    getOrbat(),
    supabase
      ? supabase.from("member_quals").select("member_id, qualification:qualifications(code)").eq("status", "approved")
      : Promise.resolve({ data: [] }),
  ]);
  const slots = orbat ? slotIndex(orbat).byMember : new Map();
  const qualsBy = new Map<string, string[]>();
  for (const q of (quals.data ?? []) as unknown as { member_id: string; qualification: { code: string } | null }[]) {
    if (q.qualification) qualsBy.set(q.member_id, [...(qualsBy.get(q.member_id) ?? []), q.qualification.code]);
  }

  const rows: DirectoryRow[] = members.map((m) => {
    const slot = slots.get(m.id);
    return {
      id: m.id,
      callsign: m.callsign,
      discord_name: m.discord_name,
      avatar_url: m.avatar_url,
      status: m.status,
      joined_at: m.joined_at,
      rank: m.rank ? { code: m.rank.code, name: m.rank.name } : null,
      // "1-1 / Alpha" → squad "1-1"; HQ slots are labelled by the HQ's own name.
      slot: slot ? { label: slot.label, roleCode: slot.slot.roleCode, squad: slot.label.split(" / ")[0] } : null,
      quals: (qualsBy.get(m.id) ?? []).sort(),
    };
  });
  return (
    <MemberDirectory
      current={rows.filter((m) => m.status !== "discharged")}
      former={rows.filter((m) => m.status === "discharged")}
    />
  );
}
