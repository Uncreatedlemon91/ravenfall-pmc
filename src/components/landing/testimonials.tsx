import { testimonials } from "@/content/site";
import { Section } from "./section";

/** Words from current operators. Renders nothing until src/content/site.ts has some. */
export function Testimonials() {
  if (testimonials.length === 0) return null;
  return (
    <Section id="voices" eyebrow="From the line" title="In their words">
      <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {testimonials.map((t) => (
          <li key={t.name} className="card relative flex flex-col p-6">
            <span aria-hidden className="font-display text-6xl leading-none text-accent/70">“</span>
            <blockquote className="-mt-4 flex-1 text-lg leading-relaxed">{t.quote}</blockquote>
            <p className="mt-6 border-t border-border pt-4">
              <span className="display text-lg">{t.name}</span>
              <span className="label-mono mt-1 block text-muted">{t.role}</span>
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
