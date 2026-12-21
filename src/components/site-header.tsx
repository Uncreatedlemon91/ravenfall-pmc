import { Suspense } from "react";
import { MainNav, PublicNav } from "./main-nav";
import { MobileNav } from "./mobile-nav";
import { ApplyButton, UserNav } from "./user-nav";
import { Wordmark } from "./wordmark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
        <Wordmark />
        <nav aria-label="Main" className="hidden flex-1 items-center justify-center md:flex">
          <Suspense fallback={<PublicNav />}>
            <MainNav />
          </Suspense>
        </nav>
        <div className="ml-auto flex items-center gap-3 md:ml-0">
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
      {/* A thin accent glint along the bottom edge, echoing the section bar's progress line. */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-px h-px bg-gradient-to-r from-transparent via-accent/40 to-transparent" />
    </header>
  );
}
