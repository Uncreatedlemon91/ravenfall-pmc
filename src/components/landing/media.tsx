import { media } from "@/content/site";
import { Section } from "./section";

/** Gallery of screenshots and clips. Hidden until src/content/site.ts lists some. */
export function Media() {
  if (media.length === 0) return null;
  return (
    <Section id="media" eyebrow="Field footage" title="Media">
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
    </Section>
  );
}
