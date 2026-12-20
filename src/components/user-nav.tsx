import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth";

export async function UserNav() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return (
      <Link
        href="/login"
        className="font-display text-sm font-medium uppercase tracking-[0.18em] text-muted hover:text-text"
      >
        Sign in
      </Link>
    );
  }
  const label = profile.callsign ?? profile.discordName;
  return (
    <Link href="/me" className="flex items-center gap-2 text-sm text-muted hover:text-text">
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
  );
}
