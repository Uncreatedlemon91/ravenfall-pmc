import Link from "next/link";
import { Suspense } from "react";
import { ApplyButton, UserNav } from "./user-nav";
import { Wordmark } from "./wordmark";

const links = [
  { href: "/#about", label: "About" },
  { href: "/#ops", label: "Ops" },
  { href: "/#structure", label: "Structure" },
  { href: "/#media", label: "Media" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="font-display text-sm font-medium uppercase tracking-[0.18em] text-muted transition-colors hover:text-text"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <Suspense fallback={<ApplyButton />}>
            <UserNav />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
