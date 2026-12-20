"use client";

import { useActionState } from "react";
import { addComment, decideApplication, type ActionState } from "../actions";

export function CommentForm({ applicationId }: { applicationId: number }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addComment, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="application_id" value={applicationId} />
      <label htmlFor="comment" className="sr-only">Add a comment</label>
      <textarea
        id="comment"
        name="body"
        rows={3}
        maxLength={2000}
        placeholder="Interview notes, concerns, who vouches for them…"
        className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm focus:border-accent focus:outline-none"
      />
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">Visible to leadership only.</p>
        <button type="submit" disabled={pending} className="btn-ghost px-4 py-2 disabled:opacity-60">
          {pending ? "Saving…" : "Add comment"}
        </button>
      </div>
      {state.error ? <p role="alert" className="text-sm text-accent-hover">{state.error}</p> : null}
    </form>
  );
}

export function DecisionForm({ applicationId, inviteUrl }: { applicationId: number; inviteUrl: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(decideApplication, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="application_id" value={applicationId} />
      <div className="space-y-1.5">
        <label htmlFor="note" className="block text-sm font-medium">Note to applicant</label>
        <p className="text-xs text-muted">Optional. Shown to the applicant with the decision.</p>
        <textarea
          id="note"
          name="note"
          rows={3}
          maxLength={1000}
          className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm focus:border-accent focus:outline-none"
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="decision" value="approve" disabled={pending} className="btn-primary disabled:opacity-60">
          Approve as Recruit
        </button>
        <button
          type="submit"
          name="decision"
          value="deny"
          disabled={pending}
          className="btn-ghost disabled:opacity-60"
          onClick={(e) => {
            if (!confirm("Deny this application?")) e.preventDefault();
          }}
        >
          Deny
        </button>
      </div>
      {state.error ? <p role="alert" className="text-sm text-accent-hover">{state.error}</p> : null}
      {state.done ? <p role="status" className="text-sm text-ok">{state.done}</p> : null}
      <p className="text-xs text-muted">
        Approving makes them a Recruit (RCT) member.
        {inviteUrl ? " Send them the Discord invite if they are not in the server yet." : ""}
      </p>
    </form>
  );
}
