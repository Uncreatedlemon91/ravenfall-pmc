import type { CSSProperties, ReactNode } from "react";
import { wallpaperSrc, type Wallpaper } from "@/lib/wallpapers";

const SLATS = 7;

/**
 * One full-screen panel of the landing page. On desktop the panels sit side
 * by side and the backdrop opens like a set of shutters when the panel
 * arrives (see <Shutters>); on phones they stack as ordinary sections.
 */
export function Panel({
  label,
  wallpaper,
  fill = false,
  children,
}: {
  label: string;
  wallpaper?: Wallpaper | null;
  /** Stretch the content to the full panel height (the hero). */
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <section data-panel data-label={label} aria-label={label} className={`relative isolate ${fill ? "panel-fill" : ""}`}>
      {wallpaper ? (
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
          {Array.from({ length: SLATS }, (_, i) => (
            <span
              key={i}
              className="shutter-slat"
              style={{ "--i": i, left: `${(i * 100) / SLATS}%`, width: `${100 / SLATS}%` } as CSSProperties}
            >
              <span
                style={{
                  left: `${-i * 100}%`,
                  width: `${SLATS * 100}%`,
                  backgroundImage: `url(${wallpaperSrc(wallpaper)})`,
                }}
              />
            </span>
          ))}
          {/* Darken the art so the copy stays readable */}
          <span className="absolute inset-0 bg-gradient-to-r from-bg via-bg/85 to-bg/55" />
          <span className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-bg" />
        </div>
      ) : null}
      <div className="panel-scroll">
        <div className="panel-inner">{children}</div>
      </div>
    </section>
  );
}
