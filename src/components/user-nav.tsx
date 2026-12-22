import Link from "next/link";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { commsUnread } from "@/lib/comms";
import { unreadCount } from "@/lib/notifications";
import { BellRing } from "./bell-ring";
import { AlertsPrompt } from "./comms/alerts-prompt";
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
  const [unread, net] = await Promise.all([unreadCount(), isMember ? commsUnread() : 0]);
  return (
    <>
      <Bell unread={unread} />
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
      <MobileNav account={{ signedIn: true, isMember, isLeader, net }} />
      {isMember ? <AlertsPrompt /> : null}
    </>
  );
}

/** The inbox link, with the number of unread notifications. */
function Bell({ unread }: { unread: number }) {
  return (
    <Link
      href="/notifications"
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className="relative flex h-10 w-10 items-center justify-center rounded-sm border border-border/80 bg-surface/50 text-muted transition-colors hover:border-accent/60 hover:text-text"
    >
      <BellRing unread={unread}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      </BellRing>
      {unread ? (
        <span
          aria-hidden
          className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-bold text-bg ring-2 ring-bg"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
