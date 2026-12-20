import { Suspense } from "react";
import { mainNav } from "@/content/nav";
import { MobileNav } from "./mobile-nav";
import { NavLink } from "./nav-link";
import { ApplyButton, UserNav } from "./user-nav";
import { Wordmark } from "./wordmark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
          {mainNav.map((l) => (
            <NavLink
              key={l.href}
              href={l.href}
              className="relative py-1 font-display text-sm font-medium uppercase tracking-[0.18em] transition-colors"
              activeClassName="text-text after:absolute after:inset-x-0 after:-bottom-[21px] after:h-0.5 after:bg-accent"
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <Suspense
            fallback={
              <>
                <ApplyButton />
                <MobileNav />
              </>
            }
          >
            <UserNav />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
