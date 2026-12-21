import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscordSignIn } from "@/components/discord-sign-in";
import Link from "next/link";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { wallpaperNamed } from "@/lib/wallpapers";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Sign in" };

const errors: Record<string, string> = {
  oauth: "Discord sign-in could not start. Please try again.",
  callback: "Sign-in did not complete. Please try again.",
  "not-configured": "Sign-in is not set up on this deployment yet.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(pageArt.login)} eyebrow="Member access" title="Sign in">
        <p className="text-lg text-muted">Welcome back, operator. Ravenfall uses your Discord account: no new password to remember.</p>
      </PageBanner>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-2">
        <section aria-label="Sign in with Discord" className="relative rounded-sm border border-accent/40 bg-surface/50 p-6 sm:p-8">
          <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden />
          <p className="label-mono text-accent">01 · Members and applicants</p>
          <p className="display mt-3 text-2xl">Continue with Discord</p>
          <p className="mt-2 text-muted">We only read your Discord name and avatar.</p>
          <div className="mt-6 space-y-4">
            <Suspense fallback={<DiscordSignIn />}>
              <LoginForm searchParams={searchParams} />
            </Suspense>
            {!isSupabaseConfigured ? <p className="text-sm text-warn">Sign-in is not configured on this deployment yet.</p> : null}
          </div>
        </section>
        <section aria-label="New here" className="rounded-sm border border-border bg-surface/30 p-6 sm:p-8">
          <p className="label-mono text-muted">02 · New here?</p>
          <p className="display mt-3 text-2xl">Not in the unit yet</p>
          <p className="mt-2 text-muted">
            Anyone can browse the schedule and the ORBAT. To claim slots and join operations, apply first: it takes about five
            minutes, and leadership reviews every application.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/apply" className="btn-primary px-5 py-2.5">
              Apply to join
            </Link>
            <Link href="/ops" className="btn-ghost px-5 py-2.5">
              See operations
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}

async function LoginForm({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const error = typeof params.error === "string" ? errors[params.error] : undefined;
  return (
    <>
      {error ? (
        <p role="alert" className="rounded-sm border border-accent/50 bg-accent/10 px-3 py-2 text-sm">
          {error}
        </p>
      ) : null}
      <DiscordSignIn next={safeNextPath(params.next)} />
    </>
  );
}
