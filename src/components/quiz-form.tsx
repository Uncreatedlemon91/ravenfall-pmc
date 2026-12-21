"use client";

import { useActionState } from "react";
import { submitQuiz, type QuizResult } from "@/app/handbook/actions";

/** Multiple-choice quiz. Graded on the server; the answers never reach the browser. */
export function QuizForm({
  articleId,
  questions,
  passedBefore,
  qualification,
}: {
  articleId: number;
  questions: { id: number; prompt: string; options: string[] }[];
  passedBefore: boolean;
  qualification: string | null;
}) {
  const [state, action, pending] = useActionState<QuizResult, FormData>(submitQuiz, {});
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="article_id" value={articleId} />
      <input type="hidden" name="count" value={questions.length} />
      <ol className="space-y-6">
        {questions.map((q, i) => (
          <li key={q.id}>
            <fieldset>
              <legend className="font-medium">
                <span className="mr-2 font-mono text-sm text-muted">{i + 1}.</span>
                {q.prompt}
              </legend>
              <div className="mt-3 grid gap-2">
                {q.options.map((o, j) => (
                  <label key={j} className="flex cursor-pointer items-center gap-3 rounded-sm border border-border px-3 py-2 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/10">
                    <input type="radio" name={`q${i}`} value={j} required className="accent-[var(--color-accent)]" />
                    {o}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary px-5 py-2.5 disabled:opacity-60">
          {pending ? "Grading…" : passedBefore ? "Retake quiz" : "Submit answers"}
        </button>
        {state.error ? <p role="alert" className="text-sm text-accent-hover">{state.error}</p> : null}
        {state.total ? (
          <p role="status" className={`text-sm ${state.passed ? "text-ok" : "text-warn"}`}>
            {state.score}/{state.total} correct.{" "}
            {state.passed
              ? qualification
                ? `Passed. ${qualification} has been proposed for an admin to sign off.`
                : "Passed."
              : "All answers must be right to pass. Re-read and try again."}
          </p>
        ) : null}
      </div>
    </form>
  );
}
