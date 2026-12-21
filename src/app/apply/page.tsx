import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DiscordSignIn } from "@/components/discord-sign-in";
import { EnlistmentSteps } from "@/components/enlistment-steps";
import { LocalTime } from "@/components/local-time";
import { PageBanner } from "@/components/page-banner";
import { SectionHeading } from "@/components/section-heading";
import { pageArt } from "@/content/nav";
import { wallpaperNamed } from "@/lib/wallpapers";
import { requirements, site } from "@/content/site";
import type { ApplicationStatus } from "@/lib/applications";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { withdrawApplication } from "./actions";
import { ApplyForm } from "./apply-form";

export const metadata: Metadata = { title: "Apply" };

export default function ApplyPage() {
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(pageArt.apply)}
        eyebrow="Enlistment · Contract open"
        title="Apply to Ravenfall"
        stats={[
          { label: "Takes", value: "5 min" },
          { label: "Minimum age", value: "18" },
          { label: "Ops a month", value: "2+" },
          {
            label: "Status",
            value: (
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-ok" aria-hidden />
                Recruiting
              </span>
            ),
          },
        ]}
      >
        <p className="text-lg text-muted">
          Tell us who you are and when you play. Leadership reads every application, and approved recruits are on the roster as a Recruit
          straight away.
        </p>
      </PageBanner>
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="application" className="min-w-0 space-y-5">
          <SectionHeading id="application" n={1}>
            Your application
          </SectionHeading>
          <Suspense fallback={<div className="h-64 animate-pulse rounded-sm border border-border bg-surface/40" />}>
            <ApplyGate />
          </Suspense>
        </section>
        <aside className="space-y-10 lg:sticky lg:top-24 lg:self-start">
          <section aria-labelledby="next-steps" className="space-y-5">
            <SectionHeading id="next-steps" n={2}>
              What happens next
            </SectionHeading>
            <EnlistmentSteps compact />
          </section>
          <section aria-labelledby="requirements" className="space-y-5">
            <SectionHeading id="requirements" n={3}>
              {requirements.title}
            </SectionHeading>
            <Requirements />
          </section>
        </aside>
      </div>
    </>
  );
}

type LatestApplication = {
  id: number;
  status: ApplicationStatus;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

async function ApplyGate() {
  if (!isSupabaseConfigured) {
    return (
      <Notice title="Online applications open soon">
        The application form is not connected yet. Until it is, reach out to leadership on Discord.
        <DiscordButton />
      </Notice>
    );
  }

  const profile = await getCurrentProfile();
  if (!profile) {
    return (
      <Panel>
        <p className="display text-2xl">Sign in with Discord first</p>
        <p className="mt-2 max-w-lg text-muted">
          Applications take about five minutes. Signing in with Discord lets leadership reach you; we only read your Discord name and
          avatar.
        </p>
        <div className="mt-6 max-w-sm">
          <DiscordSignIn next="/apply" label="Sign in with Discord to apply" />
        </div>
        <p className="mt-4 text-sm text-muted">
          Already a member?{" "}
          <Link href="/login" className="text-accent hover:text-accent-hover">
            Sign in
          </Link>{" "}
          instead.
        </p>
      </Panel>
    );
  }

  const supabase = await createClient();
  const { data } = await supabase!
    .from("applications")
    .select("id, status, review_note, created_at, reviewed_at")
    .eq("applicant_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<LatestApplication>();

  if (profile.tier !== "guest") {
    const justApproved = data?.status === "approved";
    return (
      <Notice title={justApproved ? "Welcome to Ravenfall, Recruit" : "You are already on the roster"}>
        {justApproved ? (
          <>
            Your application was approved
            {data.reviewed_at ? (
              <>
                {" "}
                on <LocalTime iso={data.reviewed_at} withZone={false} />
              </>
            ) : null}
            . Join the Discord, set your callsign on your profile, and look out for the next op.
            {data.review_note ? <Quote>{data.review_note}</Quote> : null}
          </>
        ) : (
          "You are already a member of Ravenfall."
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <DiscordButton inline />
          <Link href="/me" className="btn-ghost">
            My profile
          </Link>
        </div>
      </Notice>
    );
  }

  if (data?.status === "pending") {
    return (
      <Notice title="Application under review">
        Submitted <LocalTime iso={data.created_at} withZone={false} />. Platoon leadership reviews applications regularly, and you will see
        the decision here.
        <form action={withdrawApplication} className="mt-6">
          <input type="hidden" name="id" value={data.id} />
          <button type="submit" className="btn-ghost">
            Withdraw application
          </button>
        </form>
      </Notice>
    );
  }

  return (
    <div className="space-y-5">
      {data?.status === "denied" ? (
        <Notice title="Your last application was not accepted">
          {data.review_note ? <Quote>{data.review_note}</Quote> : null}
          You are welcome to apply again below.
        </Notice>
      ) : null}
      <Panel>
        <ApplyForm discordName={profile.discordName} />
      </Panel>
    </div>
  );
}

/** The page's main card: accent border and a bar down the left. */
function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative rounded-sm border border-accent/40 bg-surface/50 p-6 sm:p-8">
      <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden />
      {children}
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Panel>
      <p className="display text-2xl">{title}</p>
      <div className="mt-2 text-muted">{children}</div>
    </Panel>
  );
}

function Quote({ children }: { children: React.ReactNode }) {
  return <blockquote className="my-4 border-l-2 border-accent pl-4 text-text">{children}</blockquote>;
}

function DiscordButton({ inline }: { inline?: boolean }) {
  if (!site.discordInviteUrl) return null;
  return (
    <a href={site.discordInviteUrl} target="_blank" rel="noopener noreferrer" className={`btn-primary ${inline ? "" : "mt-6"}`}>
      Join our Discord
    </a>
  );
}

function Requirements() {
  return (
    <div>
      <ul className="grid gap-2.5 text-sm text-muted">
        {requirements.items.map((r) => (
          <li key={r} className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-accent" aria-hidden />
            {r}
          </li>
        ))}
      </ul>
    </div>
  );
}
