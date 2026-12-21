import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { MemberExtras } from "@/components/member-extras";
import { MemberRecordView } from "@/components/member-record";
import type { CurrentProfile } from "@/lib/auth";
import { getCatalogue, getMemberRecord } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Member record" };

export default function MemberPage({ params }: PageProps<"/members/[id]">) {
  return (
    <Suspense fallback={<BannerSkeleton wide />}>
      <RequireTier min="member" next="/members">
        {(viewer) => <Record params={params} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

async function Record({ params, viewer }: { params: PageProps<"/members/[id]">["params"]; viewer: CurrentProfile }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [record, catalogue, orbat] = await Promise.all([getMemberRecord(id), getCatalogue(), getOrbat()]);
  if (!record) notFound();
  const slot = orbat ? slotIndex(orbat).byMember.get(record.id) : undefined;
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.members)}
        eyebrow="Unit · Personnel file"
        title={record.callsign ?? record.discord_name}
        back={{ href: "/members", label: "All members" }}
      />
      <div className="mx-auto max-w-6xl space-y-8 px-5 py-12">
        <MemberRecordView
          record={record}
          viewer={viewer}
          catalogue={catalogue}
          slotLabel={slot ? `${slot.label} · ${slot.slot.roleCode}` : null}
        />
        <MemberExtras memberId={record.id} viewer={viewer} />
      </div>
    </>
  );
}
