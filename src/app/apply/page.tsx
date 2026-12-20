import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { requirements, site } from "@/content/site";

export const metadata: Metadata = { title: "Apply" };

// Phase 2 replaces this with the application form (DESIGN.md §6).
export default function ApplyPage() {
  return (
    <PageShell eyebrow="Enlistment" title="Apply to Ravenfall">
      <div className="card p-6">
        <p className="display text-xl">Online applications open soon</p>
        <p className="mt-2 text-muted">
          The application form is being built. Until it is live, reach out to leadership on Discord.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {site.discordInviteUrl ? (
            <a href={site.discordInviteUrl} target="_blank" rel="noopener noreferrer" className="btn-primary">
              Join our Discord
            </a>
          ) : null}
          <Link href="/#faq" className="btn-ghost">
            Read the FAQ
          </Link>
        </div>
      </div>
      <div className="mt-8">
        <h2 className="display text-xl">{requirements.title}</h2>
        <ul className="mt-4 space-y-2 text-muted">
          {requirements.items.map((r) => (
            <li key={r} className="flex gap-3">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-accent" aria-hidden />
              {r}
            </li>
          ))}
        </ul>
      </div>
    </PageShell>
  );
}
