import { Suspense } from "react";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ConsoleNav, type ConsoleCounts } from "./console-nav";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <p className="eyebrow">Leadership console</p>
          <h1 className="display mt-2 text-3xl">Command</h1>
        </div>
        <Suspense fallback={<ConsoleNav />}>
          <CountedNav />
        </Suspense>
      </div>
      <div className="pt-8">{children}</div>
    </div>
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
