import { mainNav } from "@/content/nav";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { wallpaperNamed } from "@/lib/wallpapers";
import { HqMenu } from "./hq-menu";
import { NavLink } from "./nav-link";

const link = "relative py-1 font-display text-sm font-medium uppercase tracking-[0.18em] transition-colors";
const active = "text-text after:absolute after:inset-x-0 after:-bottom-[21px] after:h-0.5 after:bg-accent";

/** Visitors' links: Ops and ORBAT. Also the fallback while the session loads. */
export function PublicNav() {
  return (
    <>
      {mainNav.map((l) => (
        <NavLink key={l.href} href={l.href} className={link} activeClassName={active}>
          {l.label}
        </NavLink>
      ))}
    </>
  );
}

/** Members get the HQ menu (Ops, ORBAT, staff shops and unit pages) in their place. */
export async function MainNav() {
  const profile = await getCurrentProfile();
  if (!hasTier(profile, "member")) return <PublicNav />;
  return <HqMenu wallpaper={wallpaperNamed("weapons")} />;
}
