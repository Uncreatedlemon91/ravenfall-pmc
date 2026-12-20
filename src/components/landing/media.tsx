import { media } from "@/content/site";
import { Section } from "./section";

export function Media() {
  return (
    <Section id="media" eyebrow="Field footage" title="Media">
      {media.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {["Insertion", "Contact front", "Consolidate"].map((label, i) => (
            <div
              key={label}
              className={`card relative flex aspect-video items-end overflow-hidden p-4 ${i === 0 ? "sm:col-span-2 lg:col-span-2 lg:row-span-2 lg:aspect-auto" : ""}`}
            >
              <div
                aria-hidden
                className="absolute inset-0 bg-[linear-gradient(135deg,rgba(240,122,26,0.15),transparent_55%),repeating-linear-gradient(45deg,transparent_0_14px,rgba(255,255,255,0.025)_14px_15px)]"
              />
              <p className="relative font-mono text-xs uppercase tracking-[0.2em] text-muted">
                {label} · footage incoming
              </p>
            </div>
          ))}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {media.map((m) => (
            <li key={m.src} className="card overflow-hidden">
              {m.kind === "youtube" ? (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${m.src}`}
                  title={m.caption}
                  className="aspect-video w-full"
                  allow="accelerometer; encrypted-media; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- user-supplied gallery image
                <img src={m.src} alt={m.caption} className="aspect-video w-full object-cover" loading="lazy" />
              )}
              <p className="p-3 text-sm text-muted">{m.caption}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
