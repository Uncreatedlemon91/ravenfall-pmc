import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DiscordSignIn } from "@/components/discord-sign-in";
import { EnlistmentSteps } from "@/components/enlistment-steps";
import { LocalTime } from "@/components/local-time";
import { PageShell } from "@/components/page-shell";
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
    <PageShell eyebrow="Enlistment" title="Apply to Ravenfall">
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <ApplyGate />
      </Suspense>
    </PageShell>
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
      <div className="space-y-8">
        <p className="text-muted">
          Applications take about five minutes. Sign in with Discord first so leadership can reach you.
        </p>
        <div className="card p-6">
          <DiscordSignIn next="/apply" label="Sign in with Discord to apply" />
        </div>
        <section aria-labelledby="next-steps">
          <h2 id="next-steps" className="display text-lg">What happens next</h2>
          <div className="mt-5">
            <EnlistmentSteps compact />
          </div>
        </section>
        <Requirements />
      </div>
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
                {" "}on <LocalTime iso={data.reviewed_at} withZone={false} />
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
          <Link href="/me" className="btn-ghost">My profile</Link>
        </div>
      </Notice>
    );
  }

  if (data?.status === "pending") {
    return (
      <Notice title="Application under review">
        Submitted <LocalTime iso={data.created_at} withZone={false} />. Platoon leadership reviews applications
        regularly, and you will see the decision here.
        <form action={withdrawApplication} className="mt-6">
          <input type="hidden" name="id" value={data.id} />
          <button type="submit" className="btn-ghost">Withdraw application</button>
        </form>
      </Notice>
    );
  }

  return (
    <div className="space-y-10">
      {data?.status === "denied" ? (
        <Notice title="Your last application was not accepted">
          {data.review_note ? <Quote>{data.review_note}</Quote> : null}
          You are welcome to apply again below.
        </Notice>
      ) : null}
      <Requirements />
      <ApplyForm discordName={profile.discordName} />
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-6">
      <p className="display text-xl">{title}</p>
      <div className="mt-2 text-muted">{children}</div>
    </div>
  );
}

function Quote({ children }: { children: React.ReactNode }) {
  return (
    <blockquote className="my-4 border-l-2 border-accent pl-4 text-text">{children}</blockquote>
  );
}

function DiscordButton({ inline }: { inline?: boolean }) {
  if (!site.discordInviteUrl) return null;
  return (
    <a
      href={site.discordInviteUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn-primary ${inline ? "" : "mt-6"}`}
    >
      Join our Discord
    </a>
  );
}

function Requirements() {
  return (
    <div>
      <h2 className="display text-lg">{requirements.title}</h2>
      <ul className="mt-3 grid gap-2 text-sm text-muted sm:grid-cols-2">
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
