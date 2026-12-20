import type { ReactNode } from "react";

export function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  className = "",
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`border-t border-border py-20 sm:py-24 ${className}`}>
      <div className="mx-auto max-w-6xl px-5">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={`${id}-title`} className="display mt-3 text-4xl sm:text-5xl">
          {title}
        </h2>
        {intro ? <div className="mt-4 max-w-2xl text-muted">{intro}</div> : null}
        <div className="mt-12">{children}</div>
      </div>
    </section>
  );
}
