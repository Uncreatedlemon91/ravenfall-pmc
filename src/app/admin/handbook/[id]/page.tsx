import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { ActionForm, inputClass } from "@/components/action-form";
import { SectionHeading } from "@/components/section-heading";
import { getCatalogue } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";
import { deleteArticle, deleteQuestion, saveQuestion, updateArticle } from "../actions";
import { ArticleFields } from "../article-fields";

export const metadata: Metadata = { title: "Edit article" };

type Question = { id: number; prompt: string; options: string[]; answer: number; sort_order: number };

export default function EditArticlePage({ params }: PageProps<"/admin/handbook/[id]">) {
  return (
    <Suspense fallback={<div className="card h-80 animate-pulse" />}>
      <RequireTier min="admin" next="/admin/handbook">
        {() => <Edit params={params} />}
      </RequireTier>
    </Suspense>
  );
}

async function Edit({ params }: { params: PageProps<"/admin/handbook/[id]">["params"] }) {
  const id = Number((await params).id);
  const supabase = await createClient();
  if (!Number.isInteger(id) || id <= 0 || !supabase) notFound();
  const [{ quals }, { data: a }, { data: qs }] = await Promise.all([
    getCatalogue(),
    supabase.from("articles").select("id, slug, title, category, body, required, qualification_id, sort_order").eq("id", id).maybeSingle(),
    supabase.rpc("quiz_for_editing", { p_article_id: id }),
  ]);
  if (!a) notFound();
  const questions = (qs ?? []) as Question[];

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/handbook" className="label-mono text-muted hover:text-text">← All articles</Link>
        <Link href={`/handbook/${a.slug}`} className="label-mono text-accent hover:text-accent-hover">View article →</Link>
      </div>
      <section aria-label="Article">
        <SectionHeading n={1}>{a.title}</SectionHeading>
        <ActionForm action={updateArticle} submitLabel="Save article" buttonClassName="btn-primary px-5 py-2.5" className="mt-5" toast>
          <input type="hidden" name="article_id" value={a.id} />
          <ArticleFields a={a} quals={quals} />
        </ActionForm>
      </section>

      <section aria-labelledby="quiz-title">
        <SectionHeading id="quiz-title" n={2} aside={<span className="label-mono text-muted">{questions.length} {questions.length === 1 ? "question" : "questions"}</span>}>
          Quiz
        </SectionHeading>
        <p className="mt-2 text-sm text-muted">
          Optional. Members must get every question right to pass. Answers are never sent to their browser.
        </p>
        <ul className="mt-6 space-y-3">
          {questions.map((q, i) => (
            <li key={q.id} className="rounded-sm border border-border bg-surface/50 p-4">
              <p className="label-mono text-accent">Question {String(i + 1).padStart(2, "0")}</p>
              <QuestionForm articleId={a.id} q={q} />
              <ActionForm action={deleteQuestion} submitLabel="Remove question" buttonClassName="mt-2 text-xs text-muted hover:text-accent-hover" confirmMessage="Remove this question?" toast>
                <input type="hidden" name="question_id" value={q.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-sm border border-dashed border-border p-4">
          <p className="label-mono text-muted">Add a question</p>
          <QuestionForm articleId={a.id} />
        </div>
      </section>

      <ActionForm action={deleteArticle} submitLabel="Delete article" buttonClassName="text-sm text-muted hover:text-accent-hover" confirmMessage="Delete this article, its quiz and everyone's read history?">
        <input type="hidden" name="article_id" value={a.id} />
      </ActionForm>
    </div>
  );
}

function QuestionForm({ articleId, q }: { articleId: number; q?: Question }) {
  return (
    <ActionForm action={saveQuestion} submitLabel={q ? "Save question" : "Add question"} className="mt-3" toast>
      <input type="hidden" name="article_id" value={articleId} />
      {q ? <input type="hidden" name="question_id" value={q.id} /> : null}
      <input name="prompt" required maxLength={300} defaultValue={q?.prompt} placeholder="Question" aria-label="Question" className={inputClass} />
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_6rem]">
        <textarea name="options" rows={4} required defaultValue={q?.options.join("\n")} placeholder={"Options, one per line\nFirst option\nSecond option"} aria-label="Options, one per line" className={inputClass} />
        <label className="space-y-1 text-sm">
          <span className="block text-xs text-muted">Correct option #</span>
          <input name="answer" type="number" min={1} max={6} required defaultValue={q ? q.answer + 1 : 1} className={inputClass} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs text-muted">Order</span>
          <input name="sort_order" type="number" min={-999} max={999} defaultValue={q?.sort_order ?? 0} className={inputClass} />
        </label>
      </div>
    </ActionForm>
  );
}
