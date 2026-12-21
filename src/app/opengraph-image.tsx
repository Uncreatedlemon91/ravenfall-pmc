import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { markPaths } from "@/components/mark";
import { hero, site } from "@/content/site";

export const alt = `${site.fullName}: ${hero.headline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fonts = join(process.cwd(), "assets/fonts");
const [bold, medium, backdrop] = await Promise.all([
  readFile(join(fonts, "BarlowCondensed-Bold.ttf")),
  readFile(join(fonts, "BarlowCondensed-Medium.ttf")),
  // The hero wallpaper, written by scripts/add-wallpapers.mjs. Optional.
  readFile(join(process.cwd(), "assets/share-background.jpg")).catch(() => null),
]);
const backdropSrc = backdrop ? `data:image/jpeg;base64,${backdrop.toString("base64")}` : null;

/** The card Discord, X and others show when a link to the site is shared. Rendered at build time. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 88px",
          position: "relative",
          background: "radial-gradient(ellipse 70% 80% at 85% 15%, rgba(240,122,26,0.35), transparent 60%), #1b1c1f",
          color: "#ececec",
          fontFamily: "Barlow Condensed",
        }}
      >
        {backdropSrc ? (
          <img src={backdropSrc} alt="" width={1200} height={630} style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, objectFit: "cover" }} />
        ) : null}
        {backdropSrc ? (
          <div style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630, display: "flex", background: "linear-gradient(90deg, rgba(27,28,31,0.97) 0%, rgba(27,28,31,0.85) 50%, rgba(27,28,31,0.35) 100%)" }} />
        ) : null}
        <div style={{ display: "flex", alignItems: "center", gap: 20, color: "#f07a1a", fontSize: 30, fontWeight: 500, letterSpacing: 8, textTransform: "uppercase" }}>
          <svg viewBox="0 0 32 32" width="56" height="56">
            {markPaths.map((d) => (
              <path key={d} fill="#f07a1a" d={d} />
            ))}
          </svg>
          {hero.eyebrow}
        </div>
        <div style={{ marginTop: 28, fontSize: 168, fontWeight: 700, letterSpacing: 24, lineHeight: 1, textTransform: "uppercase" }}>
          {site.name}
        </div>
        <div style={{ marginTop: 24, width: 140, height: 8, background: "#f07a1a" }} />
        <div style={{ marginTop: 40, fontSize: 48, fontWeight: 500, letterSpacing: 4, textTransform: "uppercase", color: "#d8d8d8" }}>
          {hero.headline}
        </div>
        <div style={{ marginTop: 16, fontSize: 30, fontWeight: 500, letterSpacing: 6, textTransform: "uppercase", color: "#9b9ea6" }}>
          {`${site.tagline} · Bellum Ranger platoon`}
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Barlow Condensed", data: bold, weight: 700 }, { name: "Barlow Condensed", data: medium, weight: 500 }] },
  );
}
