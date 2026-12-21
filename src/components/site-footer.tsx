import Link from "next/link";
import { site } from "@/content/site";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface/40">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-display text-lg font-bold uppercase tracking-[0.2em]">{site.fullName}</p>
          <p className="mt-1 text-sm text-muted">{site.tagline} · Bellum Ranger platoon</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-6 text-sm text-muted">
          <Link href="/apply" className="hover:text-text">Apply</Link>
          <Link href="/ops" className="hover:text-text">Operations</Link>
          <Link href="/media" className="hover:text-text">Media</Link>
          <Link href="/#faq" className="hover:text-text">FAQ</Link>
          <Link href="/login" className="hover:text-text">Member sign-in</Link>
          {site.discordInviteUrl ? (
            <a href={site.discordInviteUrl} className="hover:text-text" rel="noopener noreferrer" target="_blank">
              Discord
            </a>
          ) : null}
        </nav>
      </div>
    </footer>
  );
}
