import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import type { ActivityItem } from "@/lib/activity";

const ICON: Record<ActivityItem["kind"], string> = {
  promotion: "▲",
  qualification: "◆",
  award: "✦",
  joined: "+",
  op: "◎",
  commendation: "★",
};

/** Recent milestones. Member names link to records only when `links` is set (members). */
export function ActivityFeed({ items, links = false }: { items: ActivityItem[]; links?: boolean }) {
  if (items.length === 0) return <p className="text-sm text-muted">Quiet so far.</p>;
  return (
    <ol className="space-y-3">
      {items.map((e, i) => {
        const who = e.member_name ? `${e.rank_code ?? ""} ${e.member_name}`.trim() : null;
        return (
          <li key={`${e.kind}-${e.at}-${i}`} className="flex gap-3 text-sm">
            <span aria-hidden className={`mt-0.5 w-4 shrink-0 text-center font-mono ${e.kind === "op" ? "text-muted" : "text-accent"}`}>{ICON[e.kind]}</span>
            <div className="min-w-0 flex-1">
              <p>
                {who ? (
                  links && e.member_id ? (
                    <Link href={`/members/${e.member_id}`} className="font-medium hover:text-accent-hover">{who}</Link>
                  ) : (
                    <span className="font-medium">{who}</span>
                  )
                ) : null}
                {e.kind === "op" ? (
                  <>
                    Operation{" "}
                    {links && e.op_id ? <Link href={`/ops/${e.op_id}`} className="font-medium hover:text-accent-hover">{e.detail}</Link> : <span className="font-medium">{e.detail}</span>} completed
                  </>
                ) : e.kind === "commendation" ? (
                  <> was commended: <span className="text-text/80">&ldquo;{e.detail}&rdquo;</span></>
                ) : (
                  <span className="text-text/80"> · {e.detail}</span>
                )}
              </p>
              <p className="font-mono text-xs text-muted"><LocalTime iso={e.at} dateOnly /></p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
