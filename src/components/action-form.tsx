"use client";

import { useActionState, type ReactNode } from "react";
import type { ActionState } from "@/lib/action-state";
import { toast as showToast } from "./toaster";

/**
 * A form bound to a server action that returns ActionState. Shows the
 * action's error or confirmation under the submit button. With `toast`, the
 * result is shown as a toast instead, which outlives the form (useful when a
 * successful action re-renders the page without this form).
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className = "",
  buttonClassName = "btn-ghost px-4 py-2",
  confirmMessage,
  toast = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  buttonClassName?: string;
  confirmMessage?: string;
  toast?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const result = await action(prev, formData);
      // Toast from here rather than an effect: a successful action can unmount this form.
      if (toast && result.done) showToast(result.done);
      else if (toast && result.error) showToast(result.error, "error");
      return result;
    },
    {},
  );
  return (
    <form
      action={formAction}
      className={`space-y-3 ${className}`}
      onSubmit={(e) => {
        if (confirmMessage && !confirm(confirmMessage)) e.preventDefault();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${buttonClassName} disabled:opacity-60`}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {state.error && !toast ? <p role="alert" className="text-sm text-accent-hover">{state.error}</p> : null}
        {state.done && !toast ? <p role="status" className="text-sm text-ok">{state.done}</p> : null}
      </div>
    </form>
  );
}

export const inputClass =
  "w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text focus:border-accent focus:outline-none";
