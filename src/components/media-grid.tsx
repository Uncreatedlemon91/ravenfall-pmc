import type { MediaItem } from "@/lib/media";

/** Screenshots and YouTube clips in a responsive grid. */
export function MediaGrid({ items, className = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" }: { items: MediaItem[]; className?: string }) {
  return (
    <ul className={className}>
      {items.map((m) => (
        <li key={m.id} className="card overflow-hidden">
          {m.kind === "youtube" ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${m.src}`}
              title={m.caption || "Video"}
              className="aspect-video w-full"
              allow="accelerometer; encrypted-media; picture-in-picture"
              allowFullScreen
              loading="lazy"
            />
          ) : (
            <a href={m.src} target="_blank" rel="noreferrer" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element -- member-submitted image */}
              <img src={m.src} alt={m.caption} className="aspect-video w-full object-cover" loading="lazy" />
            </a>
          )}
          {m.caption ? <p className="p-3 text-sm text-muted">{m.caption}</p> : null}
        </li>
      ))}
    </ul>
  );
}
