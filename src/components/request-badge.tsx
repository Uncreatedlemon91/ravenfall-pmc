import { statusLabel, type RequestStatus } from "@/lib/staff";

const styles: Record<RequestStatus, string> = {
  open: "border-warn/50 text-warn",
  in_progress: "border-accent/60 text-accent",
  escalated: "border-accent/60 text-accent-hover",
  approved: "border-ok/50 text-ok",
  denied: "border-border text-muted",
  withdrawn: "border-border text-muted",
};

export function RequestBadge({ status }: { status: RequestStatus }) {
  return (
    <span className={`inline-block shrink-0 rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em] ${styles[status]}`}>
      {statusLabel[status]}
    </span>
  );
}
