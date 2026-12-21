import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { RequestBadge } from "@/components/request-badge";
import { kinds, personName, shops, type RequestRow } from "@/lib/staff";

export function RequestList({ rows, showRequester = false }: { rows: RequestRow[]; showRequester?: boolean }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/hq/requests/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:bg-surface/60 sm:flex-nowrap">
            <span className="w-8 shrink-0 font-mono text-xs text-accent">{shops[r.shop].code}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{r.subject}</span>
              <span className="block text-xs text-muted">
                {kinds[r.kind].label}
                {showRequester ? <> · {personName(r.requester)}</> : null}
                {r.assignee && r.status !== "open" ? <> · {personName(r.assignee)}</> : null}
                {" · "}
                <LocalTime iso={r.updated_at} withZone={false} dateOnly />
              </span>
            </span>
            <RequestBadge status={r.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
