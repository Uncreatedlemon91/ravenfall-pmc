import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp } from "@/components/motion";
import { Slats } from "@/components/slats";
import type { Wallpaper } from "@/lib/wallpapers";

/**
 * The top of an HQ or unit page, in the landing page's style: artwork cut
 * into slats that open on load, darkened on the left for the title.
 */
export function PageBanner({
  wallpaper,
  eyebrow,
  title,
  back,
  aside,
  stats,
  wide = true,
  children,
}: {
  wallpaper: Wallpaper | null;
  eyebrow: ReactNode;
  title: ReactNode;
  back?: { href: string; label: string };
  /** Shown beside the title on wide screens (a status badge, say). */
  aside?: ReactNode;
  /** Figures along the banner's foot, each with a small mono label. */
  stats?: { label: string; value: ReactNode }[];
  /** Match a narrow page body (max-w-3xl) instead of the full width. */
  wide?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden border-b border-border">
      {wallpaper ? <Slats wallpaper={wallpaper} openOnLoad shade="from-bg via-bg/70 to-bg/10" /> : null}
      <div className={`mx-auto px-5 pb-10 pt-8 sm:pb-14 sm:pt-12 ${wide ? "max-w-6xl" : "max-w-3xl"}`}>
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
        {stats?.length ? (
          <dl className="mt-8 grid animate-fade-up grid-cols-2 gap-x-6 border-y border-border/70 [animation-delay:140ms] sm:flex sm:flex-wrap sm:gap-x-0">
            {stats.map((s, i) => (
              <div key={s.label} className={`min-w-0 py-3 sm:pr-8 ${i ? "sm:border-l sm:border-border/70 sm:pl-6" : ""}`}>
                <dt className="label-mono text-muted">{s.label}</dt>
                <dd className="mt-1 font-display text-2xl font-semibold leading-none">{typeof s.value === "number" ? <CountUp value={s.value} /> : s.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}

/** Placeholder while a banner's data loads. */
export function BannerSkeleton({ wide = false }: { wide?: boolean }) {
  return (
    <>
      <div className="h-64 animate-scan border-b border-border bg-surface/40" />
      <div className={`mx-auto px-5 py-12 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>
        <div className="card h-72 animate-scan" />
      </div>
    </>
  );
}
