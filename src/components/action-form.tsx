"use client";

import { useActionState, type ReactNode } from "react";
import type { ActionState } from "@/lib/action-state";

/**
 * A form bound to a server action that returns ActionState. Shows the
 * action's error or confirmation under the submit button.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className = "",
  buttonClassName = "btn-ghost px-4 py-2",
  confirmMessage,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  buttonClassName?: string;
  confirmMessage?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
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
        {state.error ? <p role="alert" className="text-sm text-accent-hover">{state.error}</p> : null}
        {state.done ? <p role="status" className="text-sm text-ok">{state.done}</p> : null}
      </div>
    </form>
  );
}

export const inputClass =
  "w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text focus:border-accent focus:outline-none";
