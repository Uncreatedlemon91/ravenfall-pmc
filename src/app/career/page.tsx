import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { PageBanner } from "@/components/page-banner";
import { pageArt } from "@/content/nav";
import { RankInsignia } from "@/components/insignia";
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
          Every rank and the qualifications it needs. Earn qualifications at training sessions or by passing handbook
          quizzes; leadership promotes when you&apos;re ready.
        </p>
      </PageBanner>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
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
  const needs = (rankId: number) => (reqs?.data ?? []).filter((r) => r.rank_id === rankId).map((r) => qualById.get(r.qualification_id)!).filter(Boolean);
  const ranks = [...catalogue.ranks].sort((a, b) => a.sort_order - b.sort_order);
  const nextId = ranks.find((r) => r.sort_order > myOrder)?.id;

  return (
    <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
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

      <section aria-labelledby="quals">
        <h2 id="quals" className="display text-2xl">Qualifications</h2>
        <ul className="mt-4 space-y-3">
          {catalogue.quals.map((q) => {
            const article = (articles?.data ?? []).find((a) => a.qualification_id === q.id);
            const course = (trainings?.data ?? []).find((t) => t.qualification_id === q.id);
            return (
              <li key={q.id} className="card p-4 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className={`font-mono ${held.has(q.id) ? "text-ok" : "text-accent"}`}>{held.has(q.id) ? "✓ " : ""}{q.code}</span>
                  <span className="font-medium">{q.name}</span>
                  {pending.has(q.id) ? <span className="label-mono text-warn">Awaiting sign-off</span> : null}
                </p>
                {q.description ? <p className="mt-1 text-muted">{q.description}</p> : null}
                {!held.has(q.id) && (article || course) ? (
                  <p className="mt-2 flex flex-wrap gap-x-4 text-xs">
                    {course ? <Link href={`/ops/${course.id}`} className="text-accent hover:text-accent-hover">Next course: {course.name} →</Link> : null}
                    {article ? <Link href={`/handbook/${article.slug}`} className="text-accent hover:text-accent-hover">Quiz: {article.title} →</Link> : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
