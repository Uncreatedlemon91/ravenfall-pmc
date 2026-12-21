"use server";

import { refresh, updateTag } from "next/cache";
import { friendlyError, type ActionState } from "@/lib/action-state";
import { youtubeId } from "@/lib/media";
import { createClient } from "@/lib/supabase/server";

const uuid = /^[0-9a-f-]{36}$/i;
const num = (fd: FormData, key: string) => Number(fd.get(key)) || 0;
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

async function session() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  return id ? { supabase, id } : null;
}

function ok(message: string): ActionState {
  refresh();
  return { done: message };
}

/** Leaders write (or rewrite) the after-action report. */
export async function saveReport(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  const op = num(fd, "op_id");
  if (!s || !op) return { error: "Invalid request." };
  const summary = text(fd, "summary");
  const wentWell = text(fd, "went_well");
  const improve = text(fd, "improve");
  if (summary.length < 10 || summary.length > 4000) return { error: "Summary: 10–4000 characters." };
  if (wentWell.length > 2000 || improve.length > 2000) return { error: "Keep each list under 2000 characters." };
  const { error } = await s.supabase.from("op_reports").upsert({
    op_id: op,
    author_id: s.id,
    summary,
    went_well: wentWell || null,
    improve: improve || null,
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: friendlyError(error) };
  return ok("After-action report saved.");
}

export async function addOpComment(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  const op = num(fd, "op_id");
  const body = text(fd, "body");
  if (!s || !op) return { error: "Invalid request." };
  if (body.length < 1 || body.length > 1000) return { error: "Comments: 1–1000 characters." };
  const { error } = await s.supabase.from("op_comments").insert({ op_id: op, author_id: s.id, body });
  if (error) return { error: friendlyError(error) };
  return ok("Comment posted.");
}

export async function deleteOpComment(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  const id = num(fd, "comment_id");
  if (!s || !id) return { error: "Invalid request." };
  const { error } = await s.supabase.from("op_comments").delete().eq("id", id);
  if (error) return { error: friendlyError(error) };
  return ok("Comment deleted.");
}

export async function commend(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  const op = num(fd, "op_id");
  const to = text(fd, "to_id");
  const note = text(fd, "note");
  if (!s || !op || !uuid.test(to)) return { error: "Choose who to commend." };
  if (note.length < 5 || note.length > 280) return { error: "Say what they did well (5–280 characters)." };
  const { error } = await s.supabase.rpc("commend", { p_op_id: op, p_to_id: to, p_note: note });
  if (error) return { error: friendlyError(error) };
  return ok("Commendation sent.");
}

export async function sendFeedback(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  const op = num(fd, "op_id");
  const rating = num(fd, "rating");
  const comment = text(fd, "comment");
  if (!s || !op) return { error: "Invalid request." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Choose a rating from 1 to 5." };
  if (comment.length > 1000) return { error: "Keep the comment under 1000 characters." };
  const { error } = await s.supabase
    .from("op_feedback")
    .upsert({ op_id: op, member_id: s.id, rating, comment: comment || null });
  if (error) return { error: friendlyError(error) };
  return ok("Thanks. Leadership reads every one.");
}

/**
 * Submits a screenshot (already uploaded to the media bucket by the browser,
 * under the member's own folder) or a YouTube link for leaders to approve.
 */
export async function submitMedia(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return { error: "Please sign in again." };
  const op = num(fd, "op_id") || null;
  const caption = text(fd, "caption").slice(0, 200) || null;
  const path = text(fd, "path");
  const link = text(fd, "youtube");

  let row: { kind: "image" | "youtube"; url: string };
  if (path) {
    // Only files in the uploader's own folder of the public media bucket.
    if (!new RegExp(`^${s.id}/[A-Za-z0-9._-]+$`).test(path)) return { error: "Upload the image again." };
    const { data } = s.supabase.storage.from("media").getPublicUrl(path);
    row = { kind: "image", url: data.publicUrl };
  } else if (link) {
    const id = youtubeId(link);
    if (!id) return { error: "That doesn't look like a YouTube link." };
    row = { kind: "youtube", url: id };
  } else {
    return { error: "Choose an image or paste a YouTube link." };
  }

  const { error } = await s.supabase
    .from("media")
    .insert({ ...row, caption, op_id: op, submitted_by: s.id, status: "proposed" });
  if (error) return { error: friendlyError(error) };
  return ok("Submitted. It appears once a leader approves it.");
}

/** Leaders approve, feature or reject member media. */
export async function moderateMedia(_s: ActionState, fd: FormData): Promise<ActionState> {
  const s = await session();
  const id = num(fd, "media_id");
  const decision = text(fd, "decision");
  if (!s || !id) return { error: "Invalid request." };
  const { supabase } = s;
  if (decision === "delete") {
    const { data: item } = await supabase.from("media").select("url, kind").eq("id", id).maybeSingle();
    const { error } = await supabase.from("media").delete().eq("id", id);
    if (error) return { error: friendlyError(error) };
    const path = item?.kind === "image" ? storagePath(item.url) : null;
    if (path) await supabase.storage.from("media").remove([path]);
    updateTag("media");
    return ok("Deleted.");
  }
  const patch =
    decision === "approve" ? { status: "approved" } :
    decision === "reject" ? { status: "rejected", featured: false } :
    decision === "feature" ? { status: "approved", featured: true } :
    decision === "unfeature" ? { featured: false } : null;
  if (!patch) return { error: "Invalid request." };
  const { error } = await supabase.from("media").update(patch).eq("id", id);
  if (error) return { error: friendlyError(error) };
  updateTag("media");
  return ok(decision === "reject" ? "Rejected." : decision === "unfeature" ? "No longer featured." : "Approved.");
}

function storagePath(url: string) {
  const marker = "/storage/v1/object/public/media/";
  const at = url.indexOf(marker);
  return at === -1 ? null : decodeURIComponent(url.slice(at + marker.length));
}
