"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Themed fallback for unexpected errors below the root layout. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-80 bg-[radial-gradient(ellipse_60%_100%_at_50%_0%,rgba(240,122,26,0.16),transparent_70%)]"
      />
      <div className="mx-auto max-w-xl px-5 py-20">
        <p className="eyebrow">Signal lost</p>
        <h1 className="display mt-3 text-4xl">Comms down</h1>
        <p className="mt-6 text-muted">
          Something went wrong on our end. It is usually temporary: try again, and if it keeps happening let leadership know on Discord.
        </p>
        {digest ? <p className="mt-3 font-mono text-xs text-muted">Ref {digest}</p> : null}
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={() => retry()} className="btn-primary">
            Retry
          </button>
          <Link href="/" className="btn-ghost">
            Return to base
          </Link>
        </div>
      </div>
    </div>
  );
}
