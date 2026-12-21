import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { ActionForm } from "@/components/action-form";
import { SectionHeading } from "@/components/section-heading";
import { getCatalogue } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { createArticle } from "./actions";
import { ArticleFields } from "./article-fields";

export const metadata: Metadata = { title: "Handbook editor" };

export default function HandbookAdminPage() {
  return (
    <Suspense fallback={<div className="card h-80 animate-pulse" />}>
      <RequireTier min="admin" next="/admin/handbook">
        {() => <Editor />}
      </RequireTier>
    </Suspense>
  );
}

async function Editor() {
  const supabase = await createClient();
  const [{ quals }, articles] = await Promise.all([
    getCatalogue(),
    supabase
      ? supabase.from("articles").select("id, slug, title, category, required").order("category").order("sort_order")
      : Promise.resolve({ data: [] }),
  ]);
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
      <section aria-label="Articles">
        <SectionHeading n={1} aside={<Link href="/handbook" className="label-mono text-accent hover:text-accent-hover">View →</Link>}>
          Articles
        </SectionHeading>
        <ul className="mt-5 divide-y divide-border/60 rounded-sm border border-border">
          {(articles.data ?? []).map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-surface/40">
              <Link href={`/admin/handbook/${a.id}`} className="font-medium hover:text-accent-hover">{a.title}</Link>
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
                {a.required ? <span className="text-accent">Req · </span> : null}
                {a.category}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="New article">
        <SectionHeading n={2}>New article</SectionHeading>
        <ActionForm action={createArticle} submitLabel="Create article" buttonClassName="btn-primary px-5 py-2.5" className="mt-5">
          <ArticleFields quals={quals} />
        </ActionForm>
      </section>
    </div>
  );
}
