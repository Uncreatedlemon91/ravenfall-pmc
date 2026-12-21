import list from "@/content/wallpapers.json";

// Artwork in public/wallpapers/, listed in src/content/wallpapers.json.
// Add more with: node scripts/add-wallpapers.mjs <images or folder>

export type Wallpaper = { file: string; width: number; height: number; alt: string; hero?: boolean };

export const wallpapers: Wallpaper[] = list;
const byFile = new Map(wallpapers.map((w) => [w.file, w]));

export const wallpaperSrc = (w: Wallpaper) => `/wallpapers/${w.file}`;
export const wallpaperThumb = (w: Wallpaper) => `/wallpapers/${w.file.replace(/\.webp$/, "-thumb.webp")}`;

/** A random wallpaper's file name, for a new op's cover. */
export function randomWallpaper(): string | null {
  if (wallpapers.length === 0) return null;
  return wallpapers[Math.floor(Math.random() * wallpapers.length)].file;
}

export function isWallpaper(file: string) {
  return byFile.has(file);
}

/**
 * An op's cover: the one chosen when it was created, or (for older ops, or
 * if that file was removed) a stable pick based on its id.
 */
export function coverFor(op: { id: number; cover_image?: string | null }): Wallpaper | null {
  const chosen = op.cover_image ? byFile.get(op.cover_image) : undefined;
  if (chosen) return chosen;
  return wallpapers.length ? wallpapers[op.id % wallpapers.length] : null;
}

/** The landing page's hero image. */
export const heroWallpaper: Wallpaper | null = wallpapers.find((w) => w.hero) ?? wallpapers[0] ?? null;

/** Several wallpapers, starting from a fixed one, for decorative backdrops. */
export function pickWallpapers(count: number, skip: string[] = []): Wallpaper[] {
  return wallpapers.filter((w) => !skip.includes(w.file)).slice(0, count);
}

/** A wallpaper by file name (without .webp), falling back to the list order if it was removed. */
export function wallpaperNamed(name: string, fallback = 0): Wallpaper | null {
  return wallpapers.find((w) => w.file === `${name}.webp`) ?? wallpapers[fallback % Math.max(wallpapers.length, 1)] ?? null;
}
