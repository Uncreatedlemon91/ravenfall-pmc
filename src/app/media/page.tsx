import type { Metadata } from "next";
import { Suspense } from "react";
import { MediaGrid } from "@/components/media-grid";
import { MediaSubmit } from "@/components/media-submit";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { getPublicMedia } from "@/lib/media";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = {
  title: "Media",
  description: "Screenshots and clips from Ravenfall operations.",
};

export default function MediaPage() {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(pageArt.media)} eyebrow="Unit · Field footage" title="Media">
        <p className="text-lg text-muted">Screenshots and clips from our operations, shot by the platoon.</p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={null}>
          <Submit />
        </Suspense>
        <Gallery />
      </div>
    </>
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
    <details className="card mb-10 max-w-xl p-5">
      <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.18em]">Submit footage</summary>
      <div className="mt-4">
        <MediaSubmit userId={profile.id} />
      </div>
    </details>
  );
}
