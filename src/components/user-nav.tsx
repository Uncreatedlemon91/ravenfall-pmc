import Link from "next/link";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { MobileNav } from "./mobile-nav";
import { NavLink } from "./nav-link";

const navLink = "font-display text-sm font-medium uppercase tracking-[0.18em]";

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
        <NavLink href="/login" className={`hidden sm:inline ${navLink}`}>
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
      {isMember ? (
        <>
          <NavLink href="/handbook" className={`hidden xl:inline ${navLink}`}>
            Handbook
          </NavLink>
          <NavLink href="/members" className={`hidden lg:inline ${navLink}`}>
            Members
          </NavLink>
        </>
      ) : null}
      {isLeader ? (
        <NavLink href="/admin" className={`hidden md:inline ${navLink}`}>
          Console
        </NavLink>
      ) : null}
      <Link href="/me" className="flex items-center gap-2 text-sm text-muted hover:text-text" aria-label="My profile">
        {profile.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, tiny
          <img src={profile.avatarUrl} alt="" className="h-7 w-7 rounded-full border border-border" />
        ) : (
          <span className="h-7 w-7 rounded-full border border-border bg-surface-2" aria-hidden />
        )}
        <span className="hidden max-w-32 truncate sm:inline">
          {profile.rankCode ? <span className="font-mono text-accent">{profile.rankCode} </span> : null}
          {label}
        </span>
      </Link>
      {profile.tier === "guest" ? <ApplyButton /> : null}
      <MobileNav account={{ signedIn: true, isMember, isLeader }} />
    </>
  );
}
