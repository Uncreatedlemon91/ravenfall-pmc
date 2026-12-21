import Link from "next/link";
import type { ReactNode } from "react";

// A small, safe Markdown subset for handbook articles: #/##/### headings,
// paragraphs, - and 1. lists, > quotes, **bold**, *italic*, `code` and
// [links](https://… or /path). It builds React elements, never raw HTML.

type Block =
  | { type: "h"; level: 2 | 3 | 4; text: string }
  | { type: "p"; text: string }
  | { type: "quote"; text: string }
  | { type: "ul" | "ol"; items: string[] };

function parse(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  let quote: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") });
    if (list) blocks.push(list);
    if (quote.length) blocks.push({ type: "quote", text: quote.join(" ") });
    para = [];
    list = null;
    quote = [];
  };
  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    const ul = line.match(/^[-*•]\s+(.*)$/);
    const ol = line.match(/^\d+[.)]\s+(.*)$/);
    const q = line.match(/^>\s?(.*)$/);
    if (h) {
      flush();
      blocks.push({ type: "h", level: (h[1].length + 1) as 2 | 3 | 4, text: h[2] });
    } else if (ul || ol) {
      const type = ul ? "ul" : "ol";
      if (para.length || quote.length || (list && list.type !== type)) flush();
      list ??= { type, items: [] };
      list.items.push((ul ?? ol)![1]);
    } else if (q) {
      if (para.length || list) flush();
      quote.push(q[1]);
    } else if (list && /^\s{2,}/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line}`;
    } else {
      if (list || quote.length) flush();
      para.push(line);
    }
  }
  flush();
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
      return <code key={i} className="rounded-sm bg-surface-2 px-1 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      const href = link[2];
      if (href.startsWith("/") && !href.startsWith("//"))
        return <Link key={i} href={href} className="text-accent underline-offset-2 hover:underline">{link[1]}</Link>;
      if (/^https?:\/\//i.test(href))
        return <a key={i} href={href} target="_blank" rel="noreferrer nofollow" className="text-accent underline-offset-2 hover:underline">{link[1]}</a>;
      return link[1];
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_")))
      if (part.length > 2) return <em key={i}>{inline(part.slice(1, -1))}</em>;
    return part;
  });
}

export function Markdown({ source }: { source: string }) {
  return (
    <div className="space-y-4 leading-relaxed">
      {parse(source).map((b, i) => {
        switch (b.type) {
          case "h":
            return b.level === 2 ? (
              <h2 key={i} className="display pt-4 text-2xl">{inline(b.text)}</h2>
            ) : b.level === 3 ? (
              <h3 key={i} className="display pt-2 text-xl">{inline(b.text)}</h3>
            ) : (
              <h4 key={i} className="font-display text-sm uppercase tracking-[0.18em] text-muted">{inline(b.text)}</h4>
            );
          case "ul":
            return <ul key={i} className="list-disc space-y-1 pl-6 marker:text-accent">{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul>;
          case "ol":
            return <ol key={i} className="list-decimal space-y-1 pl-6 marker:font-mono marker:text-muted">{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>;
          case "quote":
            return <blockquote key={i} className="border-l-2 border-accent pl-4 text-muted">{inline(b.text)}</blockquote>;
          default:
            return <p key={i}>{inline(b.text)}</p>;
        }
      })}
    </div>
  );
}
