import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ArticleSummary = {
  id: number;
  slug: string;
  title: string;
  category: string;
  required: boolean;
  sort_order: number;
  updated_at: string;
  qualification: { code: string; name: string } | null;
  read: boolean;
  questions: number;
  passed: boolean;
};

export type Article = ArticleSummary & {
  body: string;
  qualification_id: number | null;
  quiz: { id: number; prompt: string; options: string[] }[];
};

/** Every handbook article with the viewer's read and quiz status. RLS: members only. */
export async function listArticles(viewerId: string): Promise<ArticleSummary[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const [articles, reads, questions, passes] = await Promise.all([
    supabase
      .from("articles")
      .select("id, slug, title, category, required, sort_order, updated_at, qualification:qualifications(code, name)")
      .order("category")
      .order("sort_order")
      .order("title"),
    supabase.from("article_reads").select("article_id").eq("member_id", viewerId),
    supabase.from("quiz_questions").select("article_id"),
    supabase.from("quiz_attempts").select("article_id").eq("member_id", viewerId).eq("passed", true),
  ]);
  const read = new Set((reads.data ?? []).map((r) => r.article_id as number));
  const passed = new Set((passes.data ?? []).map((r) => r.article_id as number));
  const count = new Map<number, number>();
  for (const q of questions.data ?? []) count.set(q.article_id as number, (count.get(q.article_id as number) ?? 0) + 1);
  return ((articles.data ?? []) as unknown as Omit<ArticleSummary, "read" | "questions" | "passed">[]).map((a) => ({
    ...a,
    read: read.has(a.id),
    questions: count.get(a.id) ?? 0,
    passed: passed.has(a.id),
  }));
}

export async function getArticle(slug: string, viewerId: string): Promise<Article | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data: a } = await supabase
    .from("articles")
    .select("id, slug, title, category, required, sort_order, updated_at, body, qualification_id, qualification:qualifications(code, name)")
    .eq("slug", slug)
    .maybeSingle();
  if (!a) return null;
  const [quiz, read, passed] = await Promise.all([
    supabase.from("quiz_questions").select("id, prompt, options").eq("article_id", a.id).order("sort_order").order("id"),
    supabase.from("article_reads").select("article_id").eq("member_id", viewerId).eq("article_id", a.id).maybeSingle(),
    supabase.from("quiz_attempts").select("id").eq("member_id", viewerId).eq("article_id", a.id).eq("passed", true).limit(1),
  ]);
  const q = (quiz.data ?? []) as Article["quiz"];
  return {
    ...(a as unknown as Omit<Article, "read" | "questions" | "passed" | "quiz">),
    quiz: q,
    questions: q.length,
    read: Boolean(read.data),
    passed: (passed.data ?? []).length > 0,
  };
}
