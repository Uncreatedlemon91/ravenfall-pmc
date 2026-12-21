import { Suspense } from "react";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { wallpaperNamed } from "@/lib/wallpapers";
import { ConsoleEyebrow, ConsoleLead, ConsoleNav, ConsoleTitle, type ConsoleCounts } from "./console-nav";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.console)}
        eyebrow={
          <Suspense fallback="Console">
            <ConsoleEyebrow />
          </Suspense>
        }
        title={
          <Suspense fallback="Console">
            <ConsoleTitle />
          </Suspense>
        }
      >
        <Suspense fallback={null}>
          <ConsoleLead />
        </Suspense>
      </PageBanner>
      <div className="sticky top-16 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-5">
          <Suspense fallback={<ConsoleNav />}>
            <CountedNav />
          </Suspense>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-5 py-10">{children}</div>
    </>
  );
}

/** Work waiting for leadership: new applications, proposals to sign off, attendance to take. */
async function CountedNav() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  if (!supabase || !hasTier(profile, "leader")) return <ConsoleNav />;

  const head = { count: "exact" as const, head: true };
  const [apps, quals, awards, promotions, attendance, media, requests] = await Promise.all([
    supabase.from("applications").select("id", head).eq("status", "pending"),
    supabase.from("member_quals").select("id", head).eq("status", "proposed"),
    supabase.from("member_awards").select("id", head).eq("status", "proposed"),
    supabase.from("promotions").select("id", head).eq("status", "proposed"),
    supabase.from("operations").select("id", head).eq("status", "published").lte("starts_at", new Date().toISOString()),
    supabase.from("media").select("id", head).eq("status", "proposed"),
    supabase.from("requests").select("id", head).in("status", ["open", "in_progress", "escalated"]),
  ]);
  const counts: ConsoleCounts = {
    applications: apps.count ?? 0,
    // Only admins can approve, so leaders aren't nagged about proposals they can't act on.
    approvals: hasTier(profile, "admin") ? (quals.count ?? 0) + (awards.count ?? 0) + (promotions.count ?? 0) : 0,
    attendance: attendance.count ?? 0,
    media: media.count ?? 0,
    requests: requests.count ?? 0,
  };
  return <ConsoleNav counts={counts} />;
}
