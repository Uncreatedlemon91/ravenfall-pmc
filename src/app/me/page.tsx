import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/auth/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { ActivityFeed } from "@/components/activity-feed";
import { MemberDashboard } from "@/components/member-dashboard";
import { MemberRecordView, Panel } from "@/components/member-record";
import { Onboarding } from "@/components/onboarding";
import { AvailabilityEditor } from "@/components/week-grid";
import { getMemberActivity } from "@/lib/activity";
import { getCurrentProfile, hasTier, type CurrentProfile } from "@/lib/auth";
import { getCatalogue, getMemberRecord } from "@/lib/records";
import { getOrbat, slotIndex } from "@/lib/roster";
import { squadOf } from "@/lib/squads";
import { createClient } from "@/lib/supabase/server";
import { addLeave, deleteLeave, updateProfile } from "./actions";

export const metadata: Metadata = { title: "Dashboard" };

export default function MePage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="eyebrow">Personnel file</p>
      <h1 className="display mt-3 text-4xl">Dashboard</h1>
      <div className="mt-8">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <Profile />
        </Suspense>
      </div>
    </div>
  );
}

async function Profile() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?next=/me");
  if (profile.tier === "guest") return <GuestView profile={profile} />;

  const supabase = await createClient();
  const [record, catalogue, orbat, activity, availability] = await Promise.all([
    getMemberRecord(profile.id),
    getCatalogue(),
    getOrbat(),
    getMemberActivity(12),
    supabase?.from("availability").select("hours").eq("member_id", profile.id).maybeSingle<{ hours: number[] }>(),
  ]);
  if (!record) return <GuestView profile={profile} />;
  const slot = orbat ? slotIndex(orbat).byMember.get(record.id) : undefined;
  const squad = orbat ? squadOf(orbat, record.id) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone")];

  return (
    <div className="space-y-8">
      <Onboarding record={record} viewer={profile} />
      <MemberDashboard record={record} viewer={profile} ranks={catalogue.ranks} />

      <nav aria-label="Shortcuts" className="flex flex-wrap gap-2">
        {squad ? <Link href={`/squads/${squad.id}`} className="btn-ghost px-4 py-2">My squad: {squad.callsign ?? squad.name}</Link> : null}
        <Link href="/hq" className="btn-ghost px-4 py-2">HQ: requests</Link>
        <Link href="/career" className="btn-ghost px-4 py-2">Career path</Link>
        <Link href="/handbook" className="btn-ghost px-4 py-2">Handbook</Link>
        <Link href="/media" className="btn-ghost px-4 py-2">Media</Link>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div id="availability" className="scroll-mt-24">
          <Panel title="When can you play?" subtitle="Your usual week. Leaders see the platoon total when picking op times.">
            <AvailabilityEditor initial={availability?.data?.hours ?? []} />
          </Panel>
        </div>
        <Panel title="Unit activity">
          <ActivityFeed items={activity} links />
        </Panel>
      </div>

      <MemberRecordView
        record={record}
        viewer={profile}
        catalogue={catalogue}
        slotLabel={slot ? `${slot.label} · ${slot.slot.roleCode}` : null}
      />

      <div className="grid gap-8 lg:grid-cols-2">
        <div id="edit-profile" className="scroll-mt-24">
        <Panel title="Edit profile">
          <ActionForm action={updateProfile} submitLabel="Save profile" buttonClassName="btn-primary px-4 py-2">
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
          </ActionForm>
        </Panel>
        </div>

        <Panel title="Leave of absence" subtitle="Dates and reason are visible to you and leadership only.">
          <ul className="mb-5 space-y-2 text-sm">
            {record.leaves.filter((l) => l.ends_on >= today).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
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
        </Panel>
      </div>

      <div className="flex flex-wrap gap-3">
        {hasTier(profile, "leader") ? <Link href="/admin" className="btn-ghost">Leadership console</Link> : null}
        <form action={signOut}>
          <button type="submit" className="btn-ghost">Sign out</button>
        </form>
      </div>
    </div>
  );
}

function GuestView({ profile }: { profile: CurrentProfile }) {
  return (
    <div className="max-w-xl space-y-6">
      <div className="card flex items-center gap-5 p-6">
        {profile.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord avatar
          <img src={profile.avatarUrl} alt="" className="h-16 w-16 rounded-full border border-border" />
        ) : (
          <div className="h-16 w-16 rounded-full border border-border bg-surface-2" aria-hidden />
        )}
        <div>
          <p className="display text-2xl">{profile.discordName}</p>
          <p className="text-sm text-muted">Not yet a member</p>
        </div>
      </div>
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
  );
}
