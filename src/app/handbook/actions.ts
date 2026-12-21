"use server";

import { refresh } from "next/cache";
import { friendlyError } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

export type QuizResult = { error?: string; score?: number; total?: number; passed?: boolean };

export async function submitQuiz(_prev: QuizResult, fd: FormData): Promise<QuizResult> {
  const supabase = await createClient();
  const article = Number(fd.get("article_id"));
  const count = Number(fd.get("count"));
  if (!supabase || !article || !Number.isInteger(count) || count < 1 || count > 50) return { error: "Invalid request." };
  const answers: number[] = [];
  for (let i = 0; i < count; i++) {
    const v = fd.get(`q${i}`);
    if (v === null) return { error: "Answer every question." };
    answers.push(Number(v));
  }
  const { data, error } = await supabase.rpc("submit_quiz", { p_article_id: article, p_answers: answers });
  if (error) return { error: friendlyError(error) };
  const row = (Array.isArray(data) ? data[0] : data) as { score: number; total: number; passed: boolean };
  refresh();
  return row;
}
