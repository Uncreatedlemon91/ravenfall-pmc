import { about } from "@/content/site";
import { Section } from "./section";

export function About() {
  return (
    <Section id="about" eyebrow={about.eyebrow} title={about.title}>
      <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-5 text-lg leading-relaxed text-muted">
          {about.paragraphs.map((p) => (
            <p key={p.slice(0, 24)}>{p}</p>
          ))}
        </div>
        <ul className="grid gap-4 sm:grid-cols-2">
          {about.values.map((v, i) => (
            <li key={v.title} className="card group p-5 transition-colors hover:border-accent/60">
              <p className="font-mono text-xs text-accent">0{i + 1}</p>
              <h3 className="display mt-2 text-xl">{v.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{v.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
