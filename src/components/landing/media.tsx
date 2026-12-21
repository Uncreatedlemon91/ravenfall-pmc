import Link from "next/link";
import { MediaGrid } from "@/components/media-grid";
import { getPublicMedia } from "@/lib/media";
import { Section } from "./section";

/** Latest approved footage. Hidden until there is some. */
export async function Media() {
  const items = await getPublicMedia(6);
  if (items.length === 0) return null;
  return (
    <Section id="media" eyebrow="Field footage" title="Media">
      <MediaGrid items={items.slice(0, 6)} />
      <Link href="/media" className="btn-ghost mt-6">All footage</Link>
    </Section>
  );
}
