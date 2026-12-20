import Link from "next/link";
import { hero, site } from "@/content/site";
import { Wordmark } from "@/components/wordmark";

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      {site.heroImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- decorative full-bleed background
        <img src={site.heroImage} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-35" />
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

      <div className="mx-auto flex min-h-[78vh] max-w-6xl flex-col justify-center px-5 py-24">
        <p className="eyebrow animate-fade-up">{hero.eyebrow}</p>
        <div className="mt-6 animate-fade-up [animation-delay:60ms]">
          <Wordmark size="lg" />
        </div>
        <p className="display mt-8 max-w-2xl animate-fade-up text-2xl text-text/90 [animation-delay:120ms] sm:text-3xl">
          {hero.headline}
        </p>
        <p className="mt-4 max-w-xl animate-fade-up text-lg leading-relaxed text-muted [animation-delay:160ms]">
          {hero.body}
        </p>
        <div className="mt-10 flex animate-fade-up flex-wrap gap-4 [animation-delay:200ms]">
          <Link href="/apply" className="btn-primary px-7 py-3 text-base">
            Apply now
          </Link>
          {site.discordInviteUrl ? (
            <a href={site.discordInviteUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost px-7 py-3 text-base">
              Join our Discord
            </a>
          ) : (
            <Link href="/#ops" className="btn-ghost px-7 py-3 text-base">
              See operations
            </Link>
          )}
        </div>
        <dl className="mt-16 grid max-w-xl grid-cols-3 gap-6 border-t border-border pt-6 font-mono text-xs uppercase tracking-[0.2em] text-muted">
          <div>
            <dt>Faction</dt>
            <dd className="mt-1 text-text">Rangers</dd>
          </div>
          <div>
            <dt>Element</dt>
            <dd className="mt-1 text-text">Platoon</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd className="mt-1 flex items-center gap-2 text-text">
              <span className="h-2 w-2 animate-pulse rounded-full bg-ok" aria-hidden />
              Recruiting
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
