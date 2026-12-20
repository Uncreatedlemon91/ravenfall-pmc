import Link from "next/link";
import { PageShell } from "@/components/page-shell";

export default function NotFound() {
  return (
    <PageShell eyebrow="Error 404" title="Off the map">
      <p className="text-muted">That grid reference does not exist.</p>
      <Link href="/" className="btn-ghost mt-6">
        Return to base
      </Link>
    </PageShell>
  );
}
