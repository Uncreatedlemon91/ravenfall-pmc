import { enlistmentSteps } from "@/content/site";

/** Apply → Review → Join as Recruit → Deploy and train. */
export function EnlistmentSteps({ compact = false }: { compact?: boolean }) {
  return (
    <ol className={`grid gap-4 ${compact ? "sm:grid-cols-2 lg:grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
      {enlistmentSteps.map((s, i) => (
        <li key={s.title} className="relative border-t-2 border-border pt-4 text-left">
          <span aria-hidden className={`absolute -top-[2px] left-0 h-[2px] w-10 ${i === 0 ? "bg-accent" : "bg-accent/50"}`} />
          <p className="font-mono text-xs text-accent">Step 0{i + 1}</p>
          <h3 className="display mt-1 text-lg">{s.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}
