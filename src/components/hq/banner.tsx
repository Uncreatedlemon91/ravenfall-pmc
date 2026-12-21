import Link from "next/link";
import type { ReactNode } from "react";
import { Slats } from "@/components/slats";
import type { Wallpaper } from "@/lib/wallpapers";

/**
 * The top of an HQ page, in the landing page's style: artwork cut into
 * slats that open on load, darkened on the left for the title.
 */
export function HqBanner({
  wallpaper,
  eyebrow,
  title,
  back,
  aside,
  children,
}: {
  wallpaper: Wallpaper | null;
  eyebrow: ReactNode;
  title: ReactNode;
  back?: { href: string; label: string };
  /** Shown beside the title on wide screens (a status badge, say). */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden border-b border-border">
      {wallpaper ? <Slats wallpaper={wallpaper} openOnLoad shade="from-bg via-bg/70 to-bg/10" /> : null}
      <div className="mx-auto max-w-6xl px-5 pb-10 pt-8 sm:pb-14 sm:pt-12">
        {back ? (
          <Link href={back.href} className="label-mono text-muted hover:text-text">
            ← {back.label}
          </Link>
        ) : null}
        <div className={`flex flex-wrap items-start justify-between gap-4 ${back ? "mt-8" : ""}`}>
          <div className="max-w-3xl animate-fade-up">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="display mt-3 text-4xl leading-tight sm:text-6xl">{title}</h1>
          </div>
          {aside ? <div className="pt-2">{aside}</div> : null}
        </div>
        {children ? <div className="mt-5 max-w-3xl animate-fade-up [animation-delay:80ms]">{children}</div> : null}
      </div>
    </section>
  );
}

/** Placeholder while a banner's data loads. */
export function BannerSkeleton() {
  return (
    <>
      <div className="h-64 animate-pulse border-b border-border bg-surface/40" />
      <div className="mx-auto max-w-4xl px-5 py-12">
        <div className="card h-72 animate-pulse" />
      </div>
    </>
  );
}
