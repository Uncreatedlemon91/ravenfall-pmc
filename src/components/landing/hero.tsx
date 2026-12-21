import Link from "next/link";
import { Suspense } from "react";
import { Countdown } from "@/components/countdown";
import { CoverImage } from "@/components/cover-image";
import { Wordmark } from "@/components/wordmark";
import { hero, site } from "@/content/site";
import { getDiscordPresence, getSiteStats } from "@/lib/stats";
import { heroWallpaper } from "@/lib/wallpapers";

export function Hero() {
  return (
    <section className="relative isolate flex flex-col overflow-hidden">
      {site.heroImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- decorative full-bleed background
        <img src={site.heroImage} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-35" />
      ) : heroWallpaper ? (
        <>
          <CoverImage wallpaper={heroWallpaper} sizes="100vw" priority className="-z-20 opacity-60" />
          {/* Keep the copy on the left readable over the artwork */}
          <div aria-hidden className="absolute inset-0 -z-20 bg-gradient-to-r from-bg via-bg/80 to-bg/10" />
        </>
      ) : null}
      {/* Atmosphere: orange glow, tactical grid, fade to page background */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_60%_at_80%_20%,rgba(240,122,26,0.28),transparent_60%),radial-gradient(ellipse_50%_50%_at_0%_100%,rgba(240,122,26,0.10),transparent_70%)]"
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-[0.07] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_80%_70%_at_50%_40%,#000_40%,transparent_100%)]"
      />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-b from-transparent to-bg" />

      <div className="mx-auto flex min-h-[78vh] w-full flex-1 max-w-6xl flex-col justify-center px-5 py-20 sm:py-24">
        <p className="eyebrow animate-fade-up">{hero.eyebrow}</p>
        <h1 className="mt-6 animate-fade-up [animation-delay:60ms]">
          <Wordmark size="lg" />
        </h1>
        <p className="display mt-8 max-w-2xl animate-fade-up text-2xl text-text/90 [animation-delay:120ms] sm:text-3xl">
          {hero.headline}
        </p>
        <p className="mt-4 max-w-xl animate-fade-up text-lg leading-relaxed text-muted [animation-delay:160ms]">
          {hero.body}
        </p>
        <div className="mt-10 flex animate-fade-up flex-wrap gap-3 [animation-delay:200ms] sm:gap-4">
          <Link href="/apply" className="btn-primary px-7 py-3 text-base">
            Apply now
          </Link>
          {site.discordInviteUrl ? (
            <a href={site.discordInviteUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost px-7 py-3 text-base">
              Join our Discord
              <Suspense fallback={null}>
                <DiscordOnline />
              </Suspense>
            </a>
          ) : (
            <Link href="/ops" className="btn-ghost px-7 py-3 text-base">
              See operations
            </Link>
          )}
        </div>
        <Suspense fallback={<Facts />}>
          <LiveFacts />
        </Suspense>
      </div>
    </section>
  );
}

async function DiscordOnline() {
  const online = await getDiscordPresence();
  if (online === null) return null;
  return (
    <span className="flex items-center gap-1.5 border-l border-border pl-3 font-mono text-xs normal-case tracking-normal text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />
      {online} online
    </span>
  );
}

async function LiveFacts() {
  const stats = await getSiteStats();
  if (!stats) return <Facts />;
  return (
    <Facts
      items={[
        { label: "Operators", value: String(stats.members) },
        { label: "Open slots", value: String(stats.openSlots) },
        stats.nextOp
          ? {
              label: "Next op",
              value: <Countdown iso={stats.nextOp.starts_at} durationMin={stats.nextOp.duration_min} />,
              href: `/ops/${stats.nextOp.id}`,
            }
          : { label: "Next op", value: "Standing by" },
      ]}
    />
  );
}

type Fact = { label: string; value: React.ReactNode; href?: string };

function Facts({ items = [{ label: "Faction", value: "Rangers" }, { label: "Element", value: "Platoon" }] }: { items?: Fact[] }) {
  return (
    <dl className="label-mono mt-14 grid max-w-2xl grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-6 text-muted sm:mt-16 sm:grid-cols-4">
      {items.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd className="mt-1 text-sm text-text">
            {f.href ? (
              <Link href={f.href} className="hover:text-accent-hover">
                {f.value}
              </Link>
            ) : (
              f.value
            )}
          </dd>
        </div>
      ))}
      <div>
        <dt>Status</dt>
        <dd className="mt-1 flex items-center gap-2 text-sm text-text">
          <span className="h-2 w-2 animate-pulse rounded-full bg-ok" aria-hidden />
          Recruiting
        </dd>
      </div>
    </dl>
  );
}
