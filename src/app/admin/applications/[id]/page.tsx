import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { LocalTime } from "@/components/local-time";
import { StatusBadge } from "@/components/status-badge";
import { SectionHeading } from "@/components/section-heading";
import { site } from "@/content/site";
import {
  bellumHours,
  labelFor,
  preferredRoles,
  referralSources,
  regions,
  type ApplicationAnswers,
  type ApplicationStatus,
} from "@/lib/applications";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RequireTier } from "../../guard";
import { CommentForm, DecisionForm } from "./review-forms";

export const metadata: Metadata = { title: "Application" };

export default function ApplicationPage({ params }: PageProps<"/admin/applications/[id]">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <RequireTier min="leader" next="/admin/applications">
        {(viewer) => <ApplicationDetail params={params} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

type Person = { discord_name: string; callsign: string | null };
type Detail = {
  id: number;
  status: ApplicationStatus;
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  answers: Partial<ApplicationAnswers>;
  applicant: { id: string; discord_name: string; discord_id: string | null; avatar_url: string | null } | null;
  reviewer: Person | null;
};
type Comment = { id: number; body: string; created_at: string; author: Person | null };

async function ApplicationDetail({
  params,
  viewer,
}: {
  params: PageProps<"/admin/applications/[id]">["params"];
  viewer: CurrentProfile;
}) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const supabase = (await createClient())!;
  const [{ data: app }, { data: comments }] = await Promise.all([
    supabase
      .from("applications")
      .select(
        "id, status, created_at, reviewed_at, review_note, answers," +
          " applicant:profiles!applications_applicant_id_fkey(id, discord_name, discord_id, avatar_url)," +
          " reviewer:profiles!applications_reviewed_by_fkey(discord_name, callsign)",
      )
      .eq("id", id)
      .maybeSingle()
      .overrideTypes<Detail, { merge: false }>(),
    supabase
      .from("application_comments")
      .select("id, body, created_at, author:profiles(discord_name, callsign)")
      .eq("application_id", id)
      .order("created_at")
      .overrideTypes<Comment[], { merge: false }>(),
  ]);
  if (!app) notFound();

  const a = app.answers;
  const name = (p: Person | null) => p?.callsign ?? p?.discord_name ?? "Unknown";

  return (
    <div>
      <Link href="/admin/applications" className="label-mono text-muted hover:text-text">
        ← All applications
      </Link>

      <div className="mt-6 flex flex-wrap items-center gap-5 border-y border-border py-5">
        {app.applicant?.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord avatar
          <img src={app.applicant.avatar_url} alt="" className="h-16 w-16 rounded-sm border border-border" />
        ) : (
          <div className="h-16 w-16 rounded-sm border border-border bg-surface-2" aria-hidden />
        )}
        <div>
          <p className="label-mono text-accent">Application #{app.id}</p>
          <h2 className="display mt-1 text-4xl">{a.ign ?? "Unnamed"}</h2>
          <p className="text-sm text-muted">
            Discord: {app.applicant?.discord_name ?? "Unknown"}
            {app.applicant?.discord_id ? <span className="font-mono"> · ID {app.applicant.discord_id}</span> : null}
          </p>
        </div>
        <div className="ml-auto text-right">
          <StatusBadge status={app.status} />
          <p className="mt-1 text-xs text-muted">
            Submitted <LocalTime iso={app.created_at} withZone={false} />
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <dl className="divide-y divide-border/60 rounded-sm border border-border">
          <Answer label="Region">{labelFor(regions, a.region)}</Answer>
          <Answer label="Time zone">{a.timezone ?? "—"}</Answer>
          <Answer label="Bellum hours">{labelFor(bellumHours, a.bellum_hours)}</Answer>
          <Answer label="Preferred role">{labelFor(preferredRoles, a.preferred_role)}</Answer>
          <Answer label="Availability">
            {(a.availability_days ?? []).join(", ") || "—"}
            {a.availability_times ? <span className="block text-muted">{a.availability_times}</span> : null}
          </Answer>
          <Answer label="Experience">{a.experience ?? <span className="text-muted">None given</span>}</Answer>
          <Answer label="Found us via">
            {labelFor(referralSources, a.referral)}
            {a.referral_detail ? <span className="text-muted"> · {a.referral_detail}</span> : null}
          </Answer>
          <Answer label="Why Ravenfall">{a.why ?? "—"}</Answer>
          <Answer label="Confirmed">18+, working microphone, chain of command</Answer>
        </dl>

        <div className="space-y-10">
          <section aria-labelledby="decision-title">
            <SectionHeading id="decision-title" n={1}>Decision</SectionHeading>
            <div className="mt-4">
              {app.status !== "pending" ? (
                <div className="space-y-2 text-sm">
                  <p>
                    <StatusBadge status={app.status} />
                    {app.reviewer ? <span className="text-muted"> by {name(app.reviewer)}</span> : null}
                    {app.reviewed_at ? (
                      <span className="text-muted"> · <LocalTime iso={app.reviewed_at} withZone={false} /></span>
                    ) : null}
                  </p>
                  {app.review_note ? <blockquote className="border-l-2 border-accent pl-3">{app.review_note}</blockquote> : null}
                </div>
              ) : hasTier(viewer, "admin") ? (
                <DecisionForm applicationId={app.id} inviteUrl={site.discordInviteUrl} />
              ) : (
                <p className="text-sm text-muted">
                  Awaiting a decision from the Platoon Leader or Platoon Sergeant. Add your view in the comments.
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="comments-title">
            <SectionHeading id="comments-title" n={2}>Leadership comments</SectionHeading>
            <ol className="mt-4 space-y-4">
              {(comments ?? []).map((c) => (
                <li key={c.id} className="rounded-sm border-l-2 border-border bg-surface/50 px-4 py-3 text-sm">
                  <p className="whitespace-pre-line">{c.body}</p>
                  <p className="mt-1 text-xs text-muted">
                    {name(c.author)} · <LocalTime iso={c.created_at} withZone={false} />
                  </p>
                </li>
              ))}
              {comments?.length ? null : <li className="text-sm text-muted">No comments yet.</li>}
            </ol>
            <div className="mt-5">
              <CommentForm applicationId={app.id} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Answer({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="font-mono text-xs uppercase tracking-[0.15em] text-muted">{label}</dt>
      <dd className="whitespace-pre-line text-sm">{children}</dd>
    </div>
  );
}
