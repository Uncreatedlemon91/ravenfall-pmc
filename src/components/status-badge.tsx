import type { ApplicationStatus } from "@/lib/applications";

const styles: Record<ApplicationStatus, string> = {
  pending: "border-warn/50 text-warn",
  approved: "border-ok/50 text-ok",
  denied: "border-accent/60 text-accent-hover",
  withdrawn: "border-border text-muted",
};

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  return (
    <span className={`inline-block rounded-sm border px-2 py-0.5 font-mono text-xs uppercase tracking-[0.15em] ${styles[status]}`}>
      {status}
    </span>
  );
}
