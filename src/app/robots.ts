import type { MetadataRoute } from "next";

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function robots(): MetadataRoute.Robots {
  return {
    // Member and leadership pages need sign-in anyway; keep them out of search.
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/me", "/members", "/auth", "/squads", "/handbook", "/career", "/hq", "/api"] },
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
