import type { ReactNode } from "react";
import { Slats } from "@/components/slats";
import type { Wallpaper } from "@/lib/wallpapers";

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
      {wallpaper ? <Slats wallpaper={wallpaper} /> : null}
      <div className="panel-scroll">
        <div className="panel-inner">{children}</div>
      </div>
    </section>
  );
}
