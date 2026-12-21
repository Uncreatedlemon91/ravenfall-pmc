import type { Metadata } from "next";
import { Suspense } from "react";
import { MediaGrid } from "@/components/media-grid";
import { MediaSubmit } from "@/components/media-submit";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { getPublicMedia } from "@/lib/media";

export const metadata: Metadata = {
  title: "Media",
  description: "Screenshots and clips from Ravenfall operations.",
};

export default function MediaPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="eyebrow">Field footage</p>
      <h1 className="display mt-3 text-4xl">Media</h1>
      <p className="mt-3 max-w-2xl text-muted">Screenshots and clips from our operations, shot by the platoon.</p>
      <Suspense fallback={null}>
        <Submit />
      </Suspense>
      <div className="mt-10">
        <Gallery />
      </div>
    </div>
  );
}

async function Gallery() {
  const items = await getPublicMedia();
  if (items.length === 0) {
    return <p className="card p-6 text-muted">No footage yet. Members can submit screenshots and clips after each op.</p>;
  }
  return <MediaGrid items={items} />;
}

async function Submit() {
  const profile = await getCurrentProfile();
  if (!hasTier(profile, "member") || !profile) return null;
  return (
    <details className="card mt-8 max-w-xl p-5">
      <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.18em]">Submit footage</summary>
      <div className="mt-4">
        <MediaSubmit userId={profile.id} />
      </div>
    </details>
  );
}
