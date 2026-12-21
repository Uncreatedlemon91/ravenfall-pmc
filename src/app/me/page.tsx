import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/auth/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { ActivityFeed } from "@/components/activity-feed";
import { MemberDashboard } from "@/components/member-dashboard";
import { MemberRecordView, PersonnelBanner, type RecordSection } from "@/components/member-record";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { Onboarding } from "@/components/onboarding";
import { AvailabilityEditor } from "@/components/week-grid";
import { getMemberActivity } from "@/lib/activity";
import { getCurrentProfile, hasTier, type CurrentProfile } from "@/lib/auth";
import { getCatalogue, getMemberRecord } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";
import { squadOf } from "@/lib/squads";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";
import { addLeave, deleteLeave, updateProfile } from "./actions";

export const metadata: Metadata = { title: "Dashboard" };

export default function MePage() {
  return (
    <Suspense fallback={<BannerSkeleton wide />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?next=/me");
  if (profile.tier === "guest") return <GuestView profile={profile} />;

  const supabase = await createClient();
  const [record, catalogue, orbat, activity, availability, settings] = await Promise.all([
    getMemberRecord(profile.id),
    getCatalogue(),
    getOrbat(),
    getMemberActivity(12),
    supabase?.from("availability").select("hours").eq("member_id", profile.id).maybeSingle<{ hours: number[] }>(),
    supabase?.from("profiles").select("discord_pings").eq("id", profile.id).maybeSingle<{ discord_pings: boolean }>(),
  ]);
  if (!record) return <GuestView profile={profile} />;
  const slot = orbat ? slotIndex(orbat).byMember.get(record.id) : undefined;
  const slotLabel = slot ? `${slot.label} · ${slot.slot.roleCode}` : null;
  const squad = orbat ? squadOf(orbat, record.id) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone")];
  const shortcuts = [
    ...(squad ? [{ href: `/squads/${squad.id}`, label: `My squad: ${squad.callsign ?? squad.name}` }] : []),
    { href: "/hq", label: "HQ: requests" },
    { href: "/career", label: "Career path" },
    { href: "/handbook", label: "Handbook" },
    { href: "/media", label: "Media" },
  ];

  const before: RecordSection[] = [
    { id: "overview", title: "Overview", wide: true, node: <MemberDashboard record={record} viewer={profile} ranks={catalogue.ranks} /> },
    {
      id: "availability",
      title: "When can you play?",
      subtitle: "Your usual week. Leaders see the platoon total when picking op times.",
      wide: true,
      node: <AvailabilityEditor initial={availability?.data?.hours ?? []} />,
    },
    { id: "activity", title: "Unit activity", node: <ActivityFeed items={activity} links /> },
  ];
  const after: RecordSection[] = [
    {
      id: "edit-profile",
      title: "Edit profile",
      node: (
        <ActionForm action={updateProfile} submitLabel="Save profile" buttonClassName="btn-primary px-4 py-2" className="max-w-xl">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Callsign</span>
            <input name="callsign" defaultValue={record.callsign ?? ""} maxLength={24} className={inputClass} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Time zone</span>
            <select name="timezone" defaultValue={record.timezone ?? ""} className={inputClass}>
              <option value="">Not set</option>
              {zones.map((z) => (
                <option key={z} value={z}>{z.replaceAll("_", " ")}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Bio</span>
            <textarea name="bio" rows={3} maxLength={1000} defaultValue={record.bio ?? ""} className={inputClass} />
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="discord_pings" defaultChecked={settings?.data?.discord_pings ?? true} className="mt-1 accent-accent" />
            <span>
              <span className="font-medium">Ping me on Discord when my record changes</span>
              <span className="block text-muted">
                Promotions, slot changes, qualifications, awards and answers to your requests are posted in the unit&rsquo;s
                Discord either way. Untick this to be named there without an @mention.
              </span>
            </span>
          </label>
        </ActionForm>
      ),
    },
    {
      id: "leave",
      title: "Leave of absence",
      subtitle: "Dates and reason are visible to you and leadership only.",
      node: (
        <div className="max-w-xl">
          <ul className="mb-5 divide-y divide-border/60 text-sm">
            {record.leaves.filter((l) => l.ends_on >= today).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <span className="font-mono">{l.starts_on} → {l.ends_on}</span>
                  {l.reason ? <span className="text-muted"> · {l.reason}</span> : null}
                </span>
                <ActionForm action={deleteLeave} submitLabel="Cancel" buttonClassName="text-xs text-muted hover:text-accent-hover" className="!space-y-0">
                  <input type="hidden" name="leave_id" value={l.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
          <ActionForm action={addLeave} submitLabel="Log leave">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span className="block font-medium">From</span>
                <input type="date" name="starts_on" min={today} className={inputClass} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="block font-medium">Until</span>
                <input type="date" name="ends_on" min={today} className={inputClass} />
              </label>
            </div>
            <input name="reason" maxLength={300} placeholder="Reason (optional)" aria-label="Reason" className={inputClass} />
          </ActionForm>
        </div>
      ),
    },
    {
      id: "account",
      title: "Account",
      node: (
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/members/${record.id}`} className="btn-ghost px-4 py-2">Your public file</Link>
          {hasTier(profile, "leader") ? <Link href="/admin" className="btn-ghost px-4 py-2">Leadership console</Link> : null}
          <form action={signOut}>
            <button type="submit" className="btn-ghost px-4 py-2">Sign out</button>
          </form>
        </div>
      ),
    },
  ];

  return (
    <>
      <PersonnelBanner record={record} viewer={profile} slotLabel={slotLabel} eyebrow="Dashboard" back={null} art={pageArt.dashboard}>
        <nav aria-label="Shortcuts" className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          {shortcuts.map((s, i) => (
            <Link key={s.href} href={s.href} className="flex items-baseline gap-2 font-display text-sm uppercase tracking-[0.18em] text-muted transition-colors hover:text-text">
              <span className="font-mono text-[11px] tracking-normal text-accent">{String(i + 1).padStart(2, "0")}</span>
              {s.label}
            </Link>
          ))}
        </nav>
      </PersonnelBanner>
      <div className="mx-auto max-w-6xl space-y-12 px-5 py-12">
        <Onboarding record={record} viewer={profile} />
        <MemberRecordView
          record={record}
          viewer={profile}
          catalogue={catalogue}
          before={before}
          after={after}
          omit={["leave"]}
         
        />
      </div>
    </>
  );
}

function GuestView({ profile }: { profile: CurrentProfile }) {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(pageArt.dashboard)} eyebrow="Dashboard" title={profile.discordName}>
        <p className="text-lg text-muted">Not yet a member.</p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <div className="max-w-xl space-y-6">
          <div className="card border-accent/40 p-6">
            <p className="display text-xl">You are not on the roster yet</p>
            <p className="mt-2 text-muted">
              Submit an application and platoon leadership will review it. Once approved you join as a Recruit.
            </p>
            <Link href="/apply" className="btn-primary mt-5">Apply to Ravenfall</Link>
          </div>
          <form action={signOut}>
            <button type="submit" className="btn-ghost">Sign out</button>
          </form>
        </div>
      </div>
    </>
  );
}
