import type { CSSProperties } from "react";
import { wallpaperSrc, type Wallpaper } from "@/lib/wallpapers";

const SLATS = 7;

/**
 * A wallpaper cut into vertical slats, darkened so copy on top stays
 * readable. On the landing page the slats open as each panel arrives; with
 * `openOnLoad` they open once when the page loads (HQ banners). Fills its
 * relatively positioned parent.
 */
export function Slats({
  wallpaper,
  openOnLoad = false,
  shade = "from-bg via-bg/85 to-bg/55",
}: {
  wallpaper: Wallpaper;
  openOnLoad?: boolean;
  /** Tailwind gradient stops for the left-to-right shade. */
  shade?: string;
}) {
  return (
    <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
      {Array.from({ length: SLATS }, (_, i) => (
        <span
          key={i}
          className={`shutter-slat ${openOnLoad ? "slat-open" : ""}`}
          style={{ "--i": i, left: `${(i * 100) / SLATS}%`, width: `${100 / SLATS}%` } as CSSProperties}
        >
          <span style={{ left: `${-i * 100}%`, width: `${SLATS * 100}%`, backgroundImage: `url(${wallpaperSrc(wallpaper)})` }} />
        </span>
      ))}
      <span className={`absolute inset-0 bg-gradient-to-r ${shade}`} />
      <span className="grain" />
      <span className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-bg" />
    </div>
  );
}
