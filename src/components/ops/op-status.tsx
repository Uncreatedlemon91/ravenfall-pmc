import type { OpStatus } from "@/lib/ops";

const styles: Record<OpStatus, string> = {
  draft: "border-warn/50 text-warn",
  published: "border-ok/50 text-ok",
  completed: "border-border text-muted",
  cancelled: "border-accent/60 text-accent-hover",
};

const labels: Record<OpStatus, string> = {
  draft: "Draft",
  published: "Sign-up open",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function OpStatusBadge({ status, closed = false }: { status: OpStatus; closed?: boolean }) {
  const label = status === "published" && closed ? "Sign-up closed" : labels[status];
  const style = status === "published" && closed ? "border-border text-text" : styles[status];
  return (
    <span className={`inline-block rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.15em] ${style}`}>
      {label}
    </span>
  );
}
