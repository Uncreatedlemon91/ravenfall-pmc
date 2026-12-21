import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { memberExtras } from "@/components/member-extras";
import { MemberRecordView, PersonnelBanner } from "@/components/member-record";
import { BannerSkeleton } from "@/components/page-banner";
import type { CurrentProfile } from "@/lib/auth";
import { getCatalogue, getMemberRecord } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";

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
  const [record, catalogue, orbat, extras] = await Promise.all([getMemberRecord(id), getCatalogue(), getOrbat(), memberExtras(id, viewer)]);
  if (!record) notFound();
  const slot = orbat ? slotIndex(orbat).byMember.get(record.id) : undefined;
  const slotLabel = slot ? `${slot.label} · ${slot.slot.roleCode}` : null;
  return (
    <>
      <PersonnelBanner record={record} viewer={viewer} slotLabel={slotLabel} />
      <div className="mx-auto max-w-6xl px-5 py-12">
        <MemberRecordView record={record} viewer={viewer} catalogue={catalogue} slotLabel={slotLabel} extras={extras} layout="page" />
      </div>
    </>
  );
}
