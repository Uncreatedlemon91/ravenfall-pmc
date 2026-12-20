import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOut } from "@/app/auth/actions";
import { PageShell } from "@/components/page-shell";
import { getCurrentProfile, hasTier } from "@/lib/auth";

export const metadata: Metadata = { title: "My profile" };

const tierLabels = { guest: "Not yet a member", member: "Member", leader: "Leader", admin: "Admin" } as const;

export default function MePage() {
  return (
    <PageShell eyebrow="Personnel file" title="My profile">
      <Suspense fallback={<div className="card h-56 animate-pulse" />}>
        <Profile />
      </Suspense>
    </PageShell>
  );
}

async function Profile() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?next=/me");

  return (
    <div className="space-y-6">
      <div className="card flex items-center gap-5 p-6">
        {profile.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar
          <img src={profile.avatarUrl} alt="" className="h-16 w-16 rounded-full border border-border" />
        ) : (
          <div className="h-16 w-16 rounded-full border border-border bg-surface-2" aria-hidden />
        )}
        <div className="min-w-0">
          <p className="display truncate text-2xl">
            {profile.rankCode ? <span className="text-accent">{profile.rankCode} </span> : null}
            {profile.callsign ?? profile.discordName}
          </p>
          <p className="text-sm text-muted">
            {profile.discordName} · {tierLabels[profile.tier]}
            {profile.rankName ? ` · ${profile.rankName}` : ""}
          </p>
        </div>
      </div>

      {profile.tier === "guest" ? (
        <div className="card border-accent/40 p-6">
          <p className="display text-xl">You are not on the roster yet</p>
          <p className="mt-2 text-muted">
            Submit an application and platoon leadership will review it. Once approved you join as a Recruit.
          </p>
          <Link href="/apply" className="btn-primary mt-5">
            Apply to Ravenfall
          </Link>
        </div>
      ) : (
        <div className="card p-6 text-muted">
          Your qualifications, awards, op history and attendance will appear here as the roster tools come online.
          {hasTier(profile, "leader") ? (
            <Link href="/admin" className="btn-ghost mt-5 flex w-fit">Leadership console</Link>
          ) : null}
        </div>
      )}

      <form action={signOut}>
        <button type="submit" className="btn-ghost">
          Sign out
        </button>
      </form>
    </div>
  );
}
