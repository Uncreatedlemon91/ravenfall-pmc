import type { MetadataRoute } from "next";

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/apply", "/ops", "/orbat", "/media"].map((path) => ({
    url: `${base}${path || "/"}`,
    changeFrequency: path === "/ops" ? "daily" : "weekly",
    priority: path === "" ? 1 : path === "/apply" ? 0.9 : 0.6,
  }));
}
