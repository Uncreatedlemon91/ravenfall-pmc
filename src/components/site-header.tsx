import { Suspense } from "react";
import { MainNav, PublicNav } from "./main-nav";
import { MobileNav } from "./mobile-nav";
import { ApplyButton, UserNav } from "./user-nav";
import { Wordmark } from "./wordmark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
          <Suspense fallback={<PublicNav />}>
            <MainNav />
          </Suspense>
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
