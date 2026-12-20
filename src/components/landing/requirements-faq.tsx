import Link from "next/link";
import { EnlistmentSteps } from "@/components/enlistment-steps";
import { faq, requirements } from "@/content/site";
import { Section } from "./section";

export function RequirementsFaq() {
  return (
    <Section id="faq" eyebrow={requirements.eyebrow} title="Requirements & FAQ">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
        <div className="card p-6">
          <h3 className="display text-xl">{requirements.title}</h3>
          <ul className="mt-4 space-y-3">
            {requirements.items.map((item) => (
              <li key={item} className="flex gap-3 text-muted">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-accent" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="divide-y divide-border border-y border-border">
          {faq.map((item) => (
            <details key={item.q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {item.q}
                <span className="font-mono text-accent transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-3 leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

export function ApplyCta() {
  return (
    <section className="relative isolate overflow-hidden border-t border-border py-24">
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_80%_at_50%_100%,rgba(240,122,26,0.22),transparent_70%)]"
      />
      <div className="mx-auto max-w-5xl px-5 text-center">
        <p className="eyebrow">Contract open</p>
        <h2 className="display mt-3 text-4xl sm:text-5xl">Ready to deploy?</h2>
        <p className="mx-auto mt-4 max-w-xl text-muted">
          Sign in with Discord, tell us about yourself, and leadership will review your application.
        </p>
        <Link href="/apply" className="btn-primary mt-8 px-8 py-3 text-base">
          Apply to Ravenfall
        </Link>
        <div className="mt-16">
          <p className="label-mono text-muted">What happens next</p>
          <div className="mt-6">
            <EnlistmentSteps />
          </div>
        </div>
      </div>
    </section>
  );
}
