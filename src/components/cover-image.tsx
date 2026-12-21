import { wallpaperSrc, wallpaperThumb, type Wallpaper } from "@/lib/wallpapers";

/**
 * A wallpaper filling its (relatively positioned) parent. Serves the 800 px
 * thumbnail to small slots and the 1920 px image to wide ones.
 */
export function CoverImage({
  wallpaper,
  sizes = "(min-width: 768px) 33vw, 100vw",
  className = "",
  priority = false,
  decorative = true,
}: {
  wallpaper: Wallpaper;
  sizes?: string;
  className?: string;
  priority?: boolean;
  decorative?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP files with their own srcset
    <img
      src={wallpaperThumb(wallpaper)}
      srcSet={`${wallpaperThumb(wallpaper)} 800w, ${wallpaperSrc(wallpaper)} 1920w`}
      sizes={sizes}
      width={wallpaper.width}
      height={wallpaper.height}
      alt={decorative ? "" : wallpaper.alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={`absolute inset-0 h-full w-full object-cover ${className}`}
    />
  );
}
