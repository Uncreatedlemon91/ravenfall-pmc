import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { listArticles, type ArticleSummary } from "@/lib/handbook";

export const metadata: Metadata = { title: "Handbook" };

export default function HandbookPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      <p className="eyebrow">Knowledge base</p>
      <h1 className="display mt-3 text-4xl">Handbook</h1>
      <p className="mt-3 max-w-2xl text-muted">
        How we operate: SOPs, guides and the standard. Some articles have a short quiz; passing it can earn the
        qualification it covers.
      </p>
      <div className="mt-8">
        <Suspense fallback={<div className="card h-80 animate-pulse" />}>
          <RequireTier min="member" next="/handbook">
            {(viewer) => <Articles viewer={viewer} />}
          </RequireTier>
        </Suspense>
      </div>
    </div>
  );
}

async function Articles({ viewer }: { viewer: CurrentProfile }) {
  const articles = await listArticles(viewer.id);
  const required = articles.filter((a) => a.required);
  const done = required.filter((a) => a.read && (a.questions === 0 || a.passed)).length;
  const categories = [...new Set(articles.map((a) => a.category))];
  return (
    <div className="space-y-10">
      {required.length ? (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="eyebrow">Required reading</p>
            <p className="mt-2">
              <span className="font-mono">{done}/{required.length}</span> complete
            </p>
          </div>
          <div className="h-2 w-full max-w-xs rounded-sm bg-surface-2" aria-hidden>
            <div className="h-2 rounded-sm bg-accent" style={{ width: `${(done / required.length) * 100}%` }} />
          </div>
        </div>
      ) : null}
      {articles.length === 0 ? <p className="card p-6 text-muted">Nothing here yet.</p> : null}
      {categories.map((c) => (
        <section key={c} aria-label={c}>
          <h2 className="font-display text-sm uppercase tracking-[0.18em] text-muted">{c}</h2>
          <ul className="mt-3 space-y-2">
            {articles.filter((a) => a.category === c).map((a) => (
              <ArticleRow key={a.id} a={a} />
            ))}
          </ul>
        </section>
      ))}
      {hasTier(viewer, "admin") ? (
        <Link href="/admin/handbook" className="btn-ghost">Edit the handbook</Link>
      ) : null}
    </div>
  );
}

function ArticleRow({ a }: { a: ArticleSummary }) {
  const complete = a.read && (a.questions === 0 || a.passed);
  return (
    <li>
      <Link href={`/handbook/${a.slug}`} className="card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 transition hover:border-accent/60">
        <span
          aria-label={complete ? "Done" : "Not done"}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${complete ? "border-ok bg-ok/15 text-ok" : "border-border text-transparent"}`}
        >
          ✓
        </span>
        <span className="min-w-0 flex-1 font-medium">{a.title}</span>
        <span className="flex flex-wrap gap-2 font-mono text-[10px] uppercase tracking-widest">
          {a.required ? <span className="text-accent">Required</span> : null}
          {a.questions ? <span className={a.passed ? "text-ok" : "text-muted"}>{a.passed ? "Quiz passed" : "Quiz"}</span> : null}
          {a.qualification ? <span className="text-muted">→ {a.qualification.code}</span> : null}
        </span>
      </Link>
    </li>
  );
}
