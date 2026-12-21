"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useActionState, useState } from "react";
import { submitMedia } from "@/app/ops/debrief-actions";
import type { ActionState } from "@/lib/action-state";
import { inputClass } from "./action-form";
import { toast } from "./toaster";

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * Submit a screenshot (uploaded straight to Supabase Storage, into the
 * member's own folder) or a YouTube link. Leaders approve before it shows.
 */
export function MediaSubmit({ userId, opId }: { userId: string; opId?: number }) {
  const [mode, setMode] = useState<"image" | "youtube">("image");
  const [state, action, pending] = useActionState(async (_prev: ActionState, fd: FormData): Promise<ActionState> => {
    if (mode === "image") {
      const file = fd.get("file");
      if (!(file instanceof File) || file.size === 0) return { error: "Choose an image." };
      if (!TYPES.includes(file.type)) return { error: "JPEG, PNG or WebP only." };
      if (file.size > MAX_BYTES) return { error: "Images up to 8 MB." };
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      );
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${userId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
      if (error) return { error: "Upload failed. Try a smaller image." };
      fd.delete("file");
      fd.set("path", path);
    }
    const result = await submitMedia({}, fd);
    if (result.done) toast(result.done);
    return result;
  }, {});

  return (
    <form action={action} className="space-y-3">
      {opId ? <input type="hidden" name="op_id" value={opId} /> : null}
      <div role="radiogroup" aria-label="Type" className="flex gap-2 text-sm">
        {(["image", "youtube"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`btn border px-3 py-1.5 ${mode === m ? "border-accent bg-accent/10" : "border-border text-muted hover:text-text"}`}
          >
            {m === "image" ? "Screenshot" : "YouTube clip"}
          </button>
        ))}
      </div>
      {mode === "image" ? (
        <input name="file" type="file" accept={TYPES.join(",")} aria-label="Screenshot" className={`${inputClass} file:mr-3 file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:text-text`} />
      ) : (
        <input name="youtube" type="url" placeholder="https://youtu.be/…" aria-label="YouTube link" className={inputClass} />
      )}
      <input name="caption" maxLength={200} placeholder="Caption (optional)" aria-label="Caption" className={inputClass} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn-ghost px-4 py-2 disabled:opacity-60">
          {pending ? "Sending…" : "Submit for approval"}
        </button>
        {state.error ? <p role="alert" className="text-sm text-accent-hover">{state.error}</p> : null}
      </div>
    </form>
  );
}
