import Link from "next/link";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { MobileNav } from "./mobile-nav";
import { NavLink } from "./nav-link";

export function ApplyButton() {
  return (
    <Link href="/apply" className="btn-primary px-4 py-2">
      Apply
    </Link>
  );
}

export async function UserNav() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return (
      <>
        <NavLink href="/login" className="hidden font-display text-sm font-medium uppercase tracking-[0.18em] transition-colors sm:inline">
          Sign in
        </NavLink>
        <ApplyButton />
        <MobileNav />
      </>
    );
  }

  const label = profile.callsign ?? profile.discordName;
  const isMember = hasTier(profile, "member");
  const isLeader = hasTier(profile, "leader");
  return (
    <>
      <Link
        href="/me"
        aria-label="My profile"
        className="group flex h-10 items-center gap-2.5 rounded-sm border border-border/80 bg-surface/50 pl-1.5 pr-3 transition-colors hover:border-accent/60"
      >
        {profile.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, tiny
          <img src={profile.avatarUrl} alt="" className="h-7 w-7 rounded-sm" />
        ) : (
          <span className="h-7 w-7 rounded-sm bg-surface-2" aria-hidden />
        )}
        <span className="hidden max-w-36 truncate font-display text-sm font-medium uppercase tracking-[0.12em] text-text sm:inline">
          {profile.rankCode ? <span className="mr-1.5 font-mono text-xs tracking-normal text-accent">{profile.rankCode}</span> : null}
          {label}
        </span>
      </Link>
      {profile.tier === "guest" ? <ApplyButton /> : null}
      <MobileNav account={{ signedIn: true, isMember, isLeader }} />
    </>
  );
}
