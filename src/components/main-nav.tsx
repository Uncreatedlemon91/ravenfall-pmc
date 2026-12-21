import { mainNav } from "@/content/nav";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { wallpaperNamed } from "@/lib/wallpapers";
import { HqMenu } from "./hq-menu";
import { NavLink } from "./nav-link";

const num = (n: number) => String(n).padStart(2, "0");

/** A numbered header link, styled by .nav-item in globals.css. */
function HeaderLink({ href, n, label }: { href: string; n: number; label: string }) {
  return (
    <NavLink href={href} className="nav-item" activeClassName="" inactiveClassName="">
      <span className="nav-num" aria-hidden>{num(n)}</span>
      {label}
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

/** Members get the HQ menu (Ops, ORBAT, shops, unit pages); leaders also get the console. */
export async function MainNav() {
  const profile = await getCurrentProfile();
  if (!hasTier(profile, "member")) return <PublicNav />;
  return (
    <>
      <HqMenu wallpaper={wallpaperNamed("weapons")} />
      {hasTier(profile, "leader") ? <HeaderLink href="/admin" n={2} label="Console" /> : null}
    </>
  );
}
