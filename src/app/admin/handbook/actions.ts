"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { createClient } from "@/lib/supabase/server";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

async function db() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Not connected");
  return supabase;
}

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

function parseArticle(fd: FormData) {
  const title = text(fd, "title");
  const slug = slugify(text(fd, "slug") || title);
  const category = text(fd, "category") || "General";
  const body = String(fd.get("body") ?? "");
  const qual = Number(fd.get("qualification_id")) || null;
  const sort = Number(fd.get("sort_order")) || 0;
  if (title.length < 3 || title.length > 120) return "Title: 3–120 characters.";
  if (!slug) return "Give the article a URL slug.";
  if (category.length < 2 || category.length > 40) return "Category: 2–40 characters.";
  if (body.length > 20000) return "Keep the article under 20,000 characters.";
  return {
    title,
    slug,
    category,
    body,
    required: fd.get("required") === "on",
    qualification_id: qual,
    sort_order: Math.max(-999, Math.min(999, sort)),
    updated_at: new Date().toISOString(),
  };
}

export async function createArticle(_s: ActionState, fd: FormData): Promise<ActionState> {
  const row = parseArticle(fd);
  if (typeof row === "string") return { error: row };
  const { data, error } = await (await db()).from("articles").insert(row).select("id").single();
  if (error) return { error: error.code === "23505" ? "An article with that slug exists." : friendlyError(error) };
  redirect(`/admin/handbook/${data.id}`);
}

export async function updateArticle(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("article_id"));
  const row = parseArticle(fd);
  if (!id) return { error: "Invalid request." };
  if (typeof row === "string") return { error: row };
  const { error } = await (await db()).from("articles").update(row).eq("id", id);
  if (error) return { error: error.code === "23505" ? "An article with that slug exists." : friendlyError(error) };
  refresh();
  return { done: "Saved." };
}

export async function deleteArticle(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("article_id"));
  if (!id) return { error: "Invalid request." };
  const { error } = await (await db()).from("articles").delete().eq("id", id);
  if (error) return { error: friendlyError(error) };
  redirect("/admin/handbook");
}

export async function saveQuestion(_s: ActionState, fd: FormData): Promise<ActionState> {
  const article = Number(fd.get("article_id"));
  const questionId = Number(fd.get("question_id")) || 0;
  const prompt = text(fd, "prompt");
  const options = text(fd, "options").split("\n").map((o) => o.trim()).filter(Boolean);
  const answer = Number(fd.get("answer")) - 1;
  const sort = Number(fd.get("sort_order")) || 0;
  if (!article) return { error: "Invalid request." };
  if (prompt.length < 3 || prompt.length > 300) return { error: "Question: 3–300 characters." };
  if (options.length < 2 || options.length > 6) return { error: "Give 2–6 options, one per line." };
  if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) return { error: `The correct option is a number from 1 to ${options.length}.` };
  const row = { article_id: article, prompt, options, answer, sort_order: sort };
  const supabase = await db();
  const { error } = questionId
    ? await supabase.from("quiz_questions").update(row).eq("id", questionId)
    : await supabase.from("quiz_questions").insert(row);
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: questionId ? "Question saved." : "Question added." };
}

export async function deleteQuestion(_s: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(fd.get("question_id"));
  if (!id) return { error: "Invalid request." };
  const { error } = await (await db()).from("quiz_questions").delete().eq("id", id);
  if (error) return { error: friendlyError(error) };
  refresh();
  return { done: "Question removed." };
}
