import { commsName, mainNav } from "@/content/nav";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { commsUnread } from "@/lib/comms";
import { wallpaperNamed } from "@/lib/wallpapers";
import { HqMenu } from "./hq-menu";
import { NavLink } from "./nav-link";

const num = (n: number) => String(n).padStart(2, "0");

/** A numbered header link, styled by .nav-item in globals.css. */
function HeaderLink({ href, n, label, badge = 0 }: { href: string; n: number; label: string; badge?: number }) {
  return (
    <NavLink href={href} className="nav-item" activeClassName="" inactiveClassName="">
      <span className="nav-num" aria-hidden>{num(n)}</span>
      {label}
      {badge ? (
        <span className="ml-1.5 rounded-sm bg-accent px-1 py-px font-mono text-[10px] font-semibold tracking-normal text-bg">
          {badge > 99 ? "99+" : badge}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </NavLink>
  );
}

/** Visitors' links: Ops and ORBAT. Also the fallback while the session loads. */
export function PublicNav() {
  return (
    <>
      {mainNav.map((l, i) => (
        <HeaderLink key={l.href} href={l.href} n={i + 1} label={l.label} />
      ))}
    </>
  );
}

/** Members get the HQ menu (Ops, ORBAT, shops, unit pages) and comms; leaders also get the console. */
export async function MainNav() {
  const profile = await getCurrentProfile();
  if (!hasTier(profile, "member")) return <PublicNav />;
  return (
    <>
      <HqMenu wallpaper={wallpaperNamed("weapons")} />
      <HeaderLink href="/comms" n={2} label={commsName} badge={await commsUnread()} />
      {hasTier(profile, "leader") ? <HeaderLink href="/admin" n={3} label="Console" /> : null}
    </>
  );
}
