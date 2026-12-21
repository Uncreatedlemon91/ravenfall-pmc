import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { MemberExtras } from "@/components/member-extras";
import { MemberRecordView } from "@/components/member-record";
import type { CurrentProfile } from "@/lib/auth";
import { getCatalogue, getMemberRecord } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";

export const metadata: Metadata = { title: "Member record" };

export default function MemberPage({ params }: PageProps<"/members/[id]">) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <Link href="/members" className="label-mono text-muted hover:text-text">
        ← All members
      </Link>
      <p className="eyebrow mt-6">Personnel file</p>
      <div className="mt-6">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="member" next="/members">
            {(viewer) => <Record params={params} viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function Record({ params, viewer }: { params: PageProps<"/members/[id]">["params"]; viewer: CurrentProfile }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [record, catalogue, orbat] = await Promise.all([getMemberRecord(id), getCatalogue(), getOrbat()]);
  if (!record) notFound();
  const slot = orbat ? slotIndex(orbat).byMember.get(record.id) : undefined;
  return (
    <div className="space-y-8">
      <MemberRecordView
        record={record}
        viewer={viewer}
        catalogue={catalogue}
        slotLabel={slot ? `${slot.label} · ${slot.slot.roleCode}` : null}
      />
      <MemberExtras memberId={record.id} viewer={viewer} />
    </div>
  );
}
