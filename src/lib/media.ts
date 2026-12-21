import { cacheLife, cacheTag } from "next/cache";
import { media as staticMedia } from "@/content/site";
import { createPublicClient } from "@/lib/supabase/public";

export type MediaItem = {
  id: number | string;
  kind: "image" | "youtube";
  src: string;
  caption: string;
  featured: boolean;
  opId: number | null;
};

/** The 11-character video id from a YouTube URL (or a bare id), else null. */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? null;
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/**
 * Approved footage for the public gallery: featured first, then newest,
 * followed by anything listed in src/content/site.ts.
 */
export async function getPublicMedia(limit = 60): Promise<MediaItem[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("media");

  const fromSite: MediaItem[] = staticMedia.map((m) => ({
    id: m.src,
    kind: m.kind,
    src: m.src,
    caption: m.caption,
    featured: false,
    opId: null,
  }));
  const supabase = createPublicClient();
  if (!supabase) return fromSite;
  const { data, error } = await supabase
    .from("media")
    .select("id, kind, url, caption, featured, op_id")
    .eq("status", "approved")
    .in("kind", ["image", "youtube"])
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("getPublicMedia:", error.message);
    return fromSite;
  }
  return [
    ...(data ?? []).map((m) => ({
      id: m.id as number,
      kind: m.kind as "image" | "youtube",
      src: m.url as string,
      caption: (m.caption as string | null) ?? "",
      featured: m.featured as boolean,
      opId: (m.op_id as number | null) ?? null,
    })),
    ...fromSite,
  ];
}
