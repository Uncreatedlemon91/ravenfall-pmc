#!/usr/bin/env node
// Adds wallpapers to the site: converts each image to WebP at two sizes in
// public/wallpapers/ (<name>.webp, 1920 px wide, and <name>-thumb.webp,
// 800 px) and lists it in src/content/wallpapers.json, keeping any alt text
// already written there. New ops pick one of these at random as their cover.
// Mark one entry "hero": true to choose the landing page and share image
// background, then run: node scripts/add-wallpapers.mjs --share
//
//   node scripts/add-wallpapers.mjs path/to/images-or-folder ...
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.join(root, "public", "wallpapers");
const manifestPath = path.join(root, "src", "content", "wallpapers.json");
const exts = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".tif", ".tiff"]);

const shareOnly = process.argv.includes("--share");
const inputs = process.argv.slice(2).filter((a) => a !== "--share").flatMap((p) =>
  fs.statSync(p).isDirectory() ? fs.readdirSync(p).map((f) => path.join(p, f)) : [p],
).filter((f) => exts.has(path.extname(f).toLowerCase()));
if (shareOnly) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  await writeShareBackground(manifest);
  process.exit(0);
}
if (inputs.length === 0) {
  console.error("Usage: node scripts/add-wallpapers.mjs <images or folders>");
  process.exit(1);
}

const slug = (f) =>
  path.basename(f, path.extname(f)).replace(/^bellum[_-]?/i, "")
    .replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "wallpaper";

const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : [];
const byFile = new Map(manifest.map((w) => [w.file, w]));
fs.mkdirSync(outDir, { recursive: true });

for (const input of inputs) {
  const name = slug(input);
  const file = `${name}.webp`;
  const img = sharp(input).rotate();
  const full = await img.clone().resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 74, effort: 5 }).toFile(path.join(outDir, file));
  await img.clone().resize({ width: 800, withoutEnlargement: true }).webp({ quality: 70, effort: 5 }).toFile(path.join(outDir, `${name}-thumb.webp`));
  const prev = byFile.get(file);
  byFile.set(file, { file, width: full.width, height: full.height, alt: prev?.alt ?? name.replace(/-/g, " "), ...(prev?.hero ? { hero: true } : {}) });
  console.log(`${file}  ${full.width}x${full.height}  ${(full.size / 1024).toFixed(0)} KB`);
}

const sorted = [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file));
fs.writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + "\n");
await writeShareBackground(sorted);
console.log(`${sorted.length} wallpapers in src/content/wallpapers.json`);

/** The link-preview card's background (JPEG: the card renderer can't read WebP). */
async function writeShareBackground(list) {
  const hero = list.find((w) => w.hero) ?? list[0];
  if (!hero) return;
  const out = path.join(root, "assets", "share-background.jpg");
  await sharp(path.join(outDir, hero.file)).resize(1200, 630, { fit: "cover" }).jpeg({ quality: 78 }).toFile(out);
  console.log(`Share image background: ${hero.file}`);
}
