import type { ReactNode } from "react";

export function PageShell({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="relative isolate">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-80 bg-[radial-gradient(ellipse_60%_100%_at_50%_0%,rgba(240,122,26,0.16),transparent_70%)]"
      />
      <div className="mx-auto max-w-xl px-5 py-20">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display mt-3 text-4xl">{title}</h1>
        <div className="mt-8">{children}</div>
      </div>
    </div>
  );
}
