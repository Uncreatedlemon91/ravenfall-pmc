import Link from "next/link";
import { addOpComment, commend, deleteOpComment, saveReport, sendFeedback } from "@/app/ops/debrief-actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { LocalTime } from "@/components/local-time";
import { MediaGrid } from "@/components/media-grid";
import { MediaSubmit } from "@/components/media-submit";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import type { Op, OpPerson } from "@/lib/ops";
import { createClient } from "@/lib/supabase/server";

const COMMEND_DAYS = 14;

type Report = { summary: string; went_well: string | null; improve: string | null; updated_at: string; author_id: string | null };
type Comment = { id: number; author_id: string; body: string; created_at: string };
type Commendation = { id: number; from_id: string; to_id: string; note: string };
type Feedback = { member_id: string; rating: number; comment: string | null };

/**
 * Everything after a completed op: the after-action report, commendations,
 * the post-op survey, comments and footage.
 */
export async function Debrief({ op, viewer, people, now }: { op: Op; viewer: CurrentProfile; people: Map<string, OpPerson>; now: number }) {
  const supabase = await createClient();
  if (!supabase) return null;
  const isLeader = hasTier(viewer, "leader");
  const [report, comments, commendations, feedback, attendees, media] = await Promise.all([
    supabase.from("op_reports").select("summary, went_well, improve, updated_at, author_id").eq("op_id", op.id).maybeSingle<Report>(),
    supabase.from("op_comments").select("id, author_id, body, created_at").eq("op_id", op.id).order("created_at").overrideTypes<Comment[], { merge: false }>(),
    supabase.from("commendations").select("id, from_id, to_id, note").eq("op_id", op.id).order("created_at").overrideTypes<Commendation[], { merge: false }>(),
    // Members see only their own; leaders see everyone's (RLS).
    supabase.from("op_feedback").select("member_id, rating, comment").eq("op_id", op.id).overrideTypes<Feedback[], { merge: false }>(),
    supabase.rpc("op_attendees", { p_op_id: op.id }),
    supabase.from("media").select("id, kind, url, caption, featured, status, submitted_by").eq("op_id", op.id).order("created_at"),
  ]);

  const name = (id: string | null) => {
    const p = id ? people.get(id) : undefined;
    return p ? `${p.rank_code ?? ""} ${p.callsign ?? p.discord_name}`.trim() : "Member";
  };
  const present = new Set(((attendees.data ?? []) as string[]));
  const attended = present.has(viewer.id);
  const commendOpen = attended && new Date(op.starts_at).getTime() > now - COMMEND_DAYS * 86_400_000;
  const myCommendation = (commendations.data ?? []).find((c) => c.from_id === viewer.id);
  const myFeedback = (feedback.data ?? []).find((f) => f.member_id === viewer.id);
  const allFeedback = feedback.data ?? [];
  const approvedMedia = (media.data ?? []).filter((m) => m.status === "approved");
  const myPending = (media.data ?? []).filter((m) => m.status === "proposed" && m.submitted_by === viewer.id).length;

  return (
    <section aria-labelledby="debrief" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2 border-t border-border pt-10">
        <div>
          <p className="eyebrow">Debrief</p>
          <h2 id="debrief" className="display mt-2 text-3xl">After action</h2>
        </div>
        {present.size > 0 ? <p className="text-sm text-muted">{present.size} attended</p> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <div className="card p-5">
            <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">After-action report</h3>
            {report.data ? (
              <div className="mt-3 space-y-4">
                <p className="whitespace-pre-line">{report.data.summary}</p>
                {report.data.went_well ? <AarList title="Sustain" tone="text-ok" body={report.data.went_well} /> : null}
                {report.data.improve ? <AarList title="Improve" tone="text-warn" body={report.data.improve} /> : null}
                <p className="text-xs text-muted">
                  {name(report.data.author_id)} · <LocalTime iso={report.data.updated_at} withZone={false} />
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">{isLeader ? "No report yet. Write one below while it's fresh." : "Leadership hasn't posted the report yet."}</p>
            )}
            {isLeader ? (
              <details className="mt-5 border-t border-border pt-4" open={!report.data}>
                <summary className="cursor-pointer text-sm text-accent hover:text-accent-hover">{report.data ? "Edit report" : "Write report"}</summary>
                <ActionForm action={saveReport} submitLabel="Save report" buttonClassName="btn-primary px-4 py-2" className="mt-4" toast>
                  <input type="hidden" name="op_id" value={op.id} />
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Summary</span>
                    <textarea name="summary" rows={4} required minLength={10} maxLength={4000} defaultValue={report.data?.summary} className={inputClass} />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Sustain (one per line)</span>
                    <textarea name="went_well" rows={3} maxLength={2000} defaultValue={report.data?.went_well ?? ""} className={inputClass} />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Improve (one per line)</span>
                    <textarea name="improve" rows={3} maxLength={2000} defaultValue={report.data?.improve ?? ""} className={inputClass} />
                  </label>
                </ActionForm>
              </details>
            ) : null}
          </div>

          <div className="card p-5">
            <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">Comments</h3>
            <ul className="mt-3 space-y-4">
              {(comments.data ?? []).map((c) => (
                <li key={c.id} className="text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={`/members/${c.author_id}`} className="font-medium hover:text-accent-hover">{name(c.author_id)}</Link>
                    <span className="flex items-center gap-3 text-xs text-muted">
                      <LocalTime iso={c.created_at} withZone={false} />
                      {c.author_id === viewer.id || hasTier(viewer, "admin") ? (
                        <ActionForm action={deleteOpComment} submitLabel="Delete" buttonClassName="text-xs text-muted hover:text-accent-hover" className="!space-y-0" toast>
                          <input type="hidden" name="comment_id" value={c.id} />
                        </ActionForm>
                      ) : null}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-line text-text/90">{c.body}</p>
                </li>
              ))}
            </ul>
            <ActionForm action={addOpComment} submitLabel="Post comment" className="mt-4" toast>
              <input type="hidden" name="op_id" value={op.id} />
              <textarea name="body" rows={2} required maxLength={1000} placeholder="Good op? Highlights, lessons, banter." aria-label="Comment" className={inputClass} />
            </ActionForm>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-5">
            <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">Commendations</h3>
            {(commendations.data ?? []).length ? (
              <ul className="mt-3 space-y-3 text-sm">
                {(commendations.data ?? []).map((c) => (
                  <li key={c.id}>
                    <p>
                      <span aria-hidden className="text-accent">★ </span>
                      <Link href={`/members/${c.to_id}`} className="font-medium hover:text-accent-hover">{name(c.to_id)}</Link>
                      <span className="text-muted"> from {name(c.from_id)}</span>
                    </p>
                    <p className="mt-0.5 text-text/90">&ldquo;{c.note}&rdquo;</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">None yet.</p>
            )}
            {commendOpen && present.size > 1 ? (
              <ActionForm action={commend} submitLabel={myCommendation ? "Change commendation" : "Commend"} className="mt-4 border-t border-border pt-4" toast>
                <input type="hidden" name="op_id" value={op.id} />
                <p className="text-xs text-muted">One per op. Who made the difference?</p>
                <select name="to_id" required defaultValue={myCommendation?.to_id ?? ""} aria-label="Who" className={inputClass}>
                  <option value="" disabled>Choose a teammate</option>
                  {[...present].filter((id) => id !== viewer.id).map((id) => (
                    <option key={id} value={id}>{name(id)}</option>
                  ))}
                </select>
                <input name="note" required minLength={5} maxLength={280} defaultValue={myCommendation?.note} placeholder="What they did well" aria-label="Note" className={inputClass} />
              </ActionForm>
            ) : null}
          </div>

          {attended ? (
            <div className="card p-5">
              <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">How was it?</h3>
              <ActionForm action={sendFeedback} submitLabel={myFeedback ? "Update" : "Send"} className="mt-3" toast>
                <input type="hidden" name="op_id" value={op.id} />
                <fieldset className="flex gap-1">
                  <legend className="sr-only">Rating</legend>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className="cursor-pointer">
                      <input type="radio" name="rating" value={n} defaultChecked={myFeedback?.rating === n} required className="peer sr-only" />
                      <span className="flex h-10 w-10 items-center justify-center rounded-sm border border-border font-mono text-sm text-muted peer-checked:border-accent peer-checked:bg-accent/15 peer-checked:text-text peer-focus-visible:outline peer-focus-visible:outline-accent">
                        {n}
                      </span>
                    </label>
                  ))}
                </fieldset>
                <p className="text-xs text-muted">1 = rough, 5 = best op in months. Only leadership sees this.</p>
                <textarea name="comment" rows={2} maxLength={1000} defaultValue={myFeedback?.comment ?? ""} placeholder="Anything leadership should know? (optional)" aria-label="Comment" className={inputClass} />
              </ActionForm>
            </div>
          ) : null}

          {isLeader && allFeedback.length > 0 ? <FeedbackSummary feedback={allFeedback} name={name} /> : null}
        </div>
      </div>

      <div className="card p-5">
        <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">Footage</h3>
        {approvedMedia.length ? (
          <div className="mt-4">
            <MediaGrid
              items={approvedMedia.map((m) => ({ id: m.id, kind: m.kind, src: m.url, caption: m.caption ?? "", featured: m.featured, opId: op.id }))}
            />
          </div>
        ) : null}
        <div className="mt-4 max-w-xl">
          <p className="mb-3 text-sm text-muted">
            Got a good screenshot or clip? Submit it. Approved footage shows here and on the public Media page.
            {myPending ? ` You have ${myPending} waiting for approval.` : ""}
          </p>
          <MediaSubmit userId={viewer.id} opId={op.id} />
        </div>
      </div>
    </section>
  );
}

function AarList({ title, tone, body }: { title: string; tone: string; body: string }) {
  return (
    <div>
      <p className={`label-mono ${tone}`}>{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
        {body.split("\n").map((l) => l.replace(/^[-*•]\s*/, "").trim()).filter(Boolean).map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

function FeedbackSummary({ feedback, name }: { feedback: Feedback[]; name: (id: string) => string }) {
  const avg = feedback.reduce((n, f) => n + f.rating, 0) / feedback.length;
  const counts = [5, 4, 3, 2, 1].map((r) => ({ r, n: feedback.filter((f) => f.rating === r).length }));
  return (
    <div className="card p-5">
      <h3 className="font-display text-sm uppercase tracking-[0.18em] text-muted">Survey · leaders only</h3>
      <p className="mt-3">
        <span className="font-display text-4xl font-bold">{avg.toFixed(1)}</span>
        <span className="text-sm text-muted"> / 5 from {feedback.length}</span>
      </p>
      <ul className="mt-3 space-y-1">
        {counts.map(({ r, n }) => (
          <li key={r} className="flex items-center gap-2 font-mono text-xs text-muted">
            <span className="w-3">{r}</span>
            <span className="h-2 flex-1 rounded-sm bg-surface-2">
              <span className="block h-2 rounded-sm bg-accent" style={{ width: `${(n / feedback.length) * 100}%` }} />
            </span>
            <span className="w-4 text-right">{n}</span>
          </li>
        ))}
      </ul>
      {feedback.some((f) => f.comment) ? (
        <ul className="mt-4 space-y-2 border-t border-border pt-3 text-sm">
          {feedback.filter((f) => f.comment).map((f) => (
            <li key={f.member_id}>
              <span className="font-mono text-xs text-muted">{f.rating}/5 · {name(f.member_id)}</span>
              <p>{f.comment}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
