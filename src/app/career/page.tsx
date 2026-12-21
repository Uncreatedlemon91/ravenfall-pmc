import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { RankInsignia } from "@/components/insignia";
import { LocalTime } from "@/components/local-time";
import { SectionHeading } from "@/components/section-heading";
import type { CurrentProfile } from "@/lib/auth";
import { getCatalogue, getMemberRecord } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Career path" };

export default function CareerPage() {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(pageArt.career)} eyebrow="Unit · Progression" title="Career path">
        <p className="text-lg text-muted">
          Every rank and the qualifications it needs. Earn qualifications at training sessions or by passing handbook quizzes; leadership
          promotes when you&apos;re ready.
        </p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={<div className="card h-96 animate-scan" />}>
          <RequireTier min="member" next="/career">
            {(viewer) => <Ladder viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </>
  );
}

async function Ladder({ viewer }: { viewer: CurrentProfile }) {
  const supabase = await createClient();
  const [catalogue, record, reqs, articles, trainings] = await Promise.all([
    getCatalogue(),
    getMemberRecord(viewer.id),
    supabase?.from("rank_requirements").select("rank_id, qualification_id"),
    supabase?.from("articles").select("slug, title, qualification_id").not("qualification_id", "is", null),
    supabase
      ?.from("operations")
      .select("id, name, starts_at, qualification_id")
      .eq("kind", "training")
      .eq("status", "published")
      .gt("starts_at", new Date().toISOString())
      .order("starts_at"),
  ]);
  const myOrder = record?.rank?.sort_order ?? -Infinity;
  const held = new Set((record?.quals ?? []).filter((q) => q.status === "approved").map((q) => q.qualification.id));
  const pending = new Set((record?.quals ?? []).filter((q) => q.status === "proposed").map((q) => q.qualification.id));
  const qualById = new Map(catalogue.quals.map((q) => [q.id, q]));
  const needs = (rankId: number) =>
    (reqs?.data ?? [])
      .filter((r) => r.rank_id === rankId)
      .map((r) => qualById.get(r.qualification_id)!)
      .filter(Boolean);
  const ranks = [...catalogue.ranks].sort((a, b) => a.sort_order - b.sort_order);
  const nextId = ranks.find((r) => r.sort_order > myOrder)?.id;
  const nextNeeds = new Set(nextId ? needs(nextId).map((q) => q.id) : []);
  // Courses for qualifications this member doesn't hold yet; the ones their
  // next rank needs first.
  const forMe = (trainings?.data ?? [])
    .filter((t) => t.qualification_id && !held.has(t.qualification_id))
    .map((t) => ({ ...t, qual: qualById.get(t.qualification_id!), forNext: nextNeeds.has(t.qualification_id!) }))
    .sort((a, b) => Number(b.forNext) - Number(a.forNext) || a.starts_at.localeCompare(b.starts_at));

  return (
    <div className="space-y-12">
      <section aria-labelledby="training" className="space-y-5">
        <SectionHeading
          id="training"
          n={1}
          aside={
            <Link href="/ops" className="text-sm text-accent hover:text-accent-hover">
              All ops →
            </Link>
          }
        >
          Training for you
        </SectionHeading>
        {forMe.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {forMe.map((t) => (
              <li key={t.id}>
                <Link data-reveal
                  href={`/ops/${t.id}`}
                  className={`group relative flex h-full items-center gap-4 overflow-hidden rounded-sm border bg-surface/40 p-4 transition-colors hover:border-muted/60 ${t.forNext ? "border-accent/40" : "border-border"}`}
                >
                  <span
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-500 group-hover:scale-x-100"
                  />
                  <span className="w-14 shrink-0 font-mono text-sm text-accent">{t.qual?.code ?? "TR"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.name}</span>
                    <span className="block font-mono text-xs text-muted">
                      <LocalTime iso={t.starts_at} />
                    </span>
                  </span>
                  {t.forNext ? <span className="label-mono shrink-0 text-accent">For your next rank</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            No courses scheduled for qualifications you&apos;re missing. Handbook quizzes below count too, or ask your squad leader.
          </p>
        )}
      </section>
      <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <section aria-labelledby="ladder" className="space-y-5">
          <SectionHeading id="ladder" n={2}>
            Ranks
          </SectionHeading>
          <ol className="relative space-y-3 border-l border-border pl-6">
            {ranks.map((r) => {
              const state = r.sort_order < myOrder ? "past" : r.sort_order === myOrder ? "current" : r.id === nextId ? "next" : "future";
              const quals = needs(r.id);
              return (
                <li key={r.id} className="relative">
                  <span
                    aria-hidden
                    className={`absolute -left-[1.95rem] top-5 h-3 w-3 rounded-full border-2 ${state === "current" ? "border-accent bg-accent" : state === "past" ? "border-ok bg-ok" : state === "next" ? "border-accent bg-bg" : "border-border bg-bg"}`}
                  />
                  <div className={`card p-4 ${state === "current" ? "border-accent/60" : state === "next" ? "border-accent/30" : ""}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <RankInsignia code={r.code} name={r.name} size={22} className="text-muted" />
                      <span className="font-mono text-sm text-accent">{r.code}</span>
                      <span className="font-medium">{r.name}</span>
                      {state === "current" ? <span className="label-mono text-accent">You are here</span> : null}
                      {state === "next" ? <span className="label-mono text-muted">Next</span> : null}
                    </div>
                    {quals.length ? (
                      <ul className="mt-3 flex flex-wrap gap-1.5">
                        {quals.map((q) => (
                          <li
                            key={q.id}
                            title={q.name}
                            className={`rounded-sm border px-2 py-0.5 font-mono text-xs ${held.has(q.id) ? "border-ok/60 text-ok" : pending.has(q.id) ? "border-warn/60 text-warn" : "border-border text-muted"}`}
                          >
                            {held.has(q.id) ? "✓ " : pending.has(q.id) ? "… " : ""}
                            {q.code}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="quals" className="space-y-5">
          <SectionHeading id="quals" n={3}>
            Qualifications
          </SectionHeading>
          <ul className="space-y-3">
            {catalogue.quals.map((q) => {
              const article = (articles?.data ?? []).find((a) => a.qualification_id === q.id);
              const course = (trainings?.data ?? []).find((t) => t.qualification_id === q.id);
              return (
                <li key={q.id} className="card p-4 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={`font-mono ${held.has(q.id) ? "text-ok" : "text-accent"}`}>
                      {held.has(q.id) ? "✓ " : ""}
                      {q.code}
                    </span>
                    <span className="font-medium">{q.name}</span>
                    {pending.has(q.id) ? <span className="label-mono text-warn">Awaiting sign-off</span> : null}
                  </p>
                  {q.description ? <p className="mt-1 text-muted">{q.description}</p> : null}
                  {!held.has(q.id) && (article || course) ? (
                    <p className="mt-2 flex flex-wrap gap-x-4 text-xs">
                      {course ? (
                        <Link href={`/ops/${course.id}`} className="text-accent hover:text-accent-hover">
                          Next course: {course.name} →
                        </Link>
                      ) : null}
                      {article ? (
                        <Link href={`/handbook/${article.slug}`} className="text-accent hover:text-accent-hover">
                          Quiz: {article.title} →
                        </Link>
                      ) : null}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
