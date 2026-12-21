import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { moderateMedia } from "@/app/ops/debrief-actions";
import { ActionForm } from "@/components/action-form";
import { MediaGrid } from "@/components/media-grid";
import { SectionHeading } from "@/components/section-heading";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Media" };

type Row = {
  id: number;
  kind: "image" | "youtube" | "twitch";
  url: string;
  caption: string | null;
  status: "proposed" | "approved" | "rejected";
  featured: boolean;
  created_at: string;
  op: { id: number; name: string } | null;
  submitter: { id: string; callsign: string | null; discord_name: string } | null;
};

export default function MediaAdminPage() {
  return (
    <Suspense fallback={<div className="card h-80 animate-pulse" />}>
      <RequireTier min="leader" next="/admin/media">
        {() => <Queue />}
      </RequireTier>
    </Suspense>
  );
}

async function Queue() {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data } = await supabase
    .from("media")
    .select("id, kind, url, caption, status, featured, created_at, op:operations(id, name), submitter:profiles!media_submitted_by_fkey(id, callsign, discord_name)")
    .in("status", ["proposed", "approved"])
    .order("created_at", { ascending: false })
    .limit(100)
    .overrideTypes<Row[], { merge: false }>();
  const rows = (data ?? []).filter((m) => m.kind !== "twitch");
  const pending = rows.filter((m) => m.status === "proposed");
  const live = rows.filter((m) => m.status === "approved");
  return (
    <div className="space-y-12">
      <section aria-labelledby="pending">
        <SectionHeading id="pending" n={1}>Waiting for approval ({pending.length})</SectionHeading>
        {pending.length === 0 ? <p className="mt-4 text-sm text-muted">Nothing waiting.</p> : null}
        <ul className="mt-5 grid gap-6 md:grid-cols-2">
          {pending.map((m) => (
            <Item key={m.id} m={m} actions={["approve", "feature", "reject"]} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="live">
        <SectionHeading
          id="live"
          n={2}
          aside={<Link href="/media" className="label-mono text-accent hover:text-accent-hover">View the gallery →</Link>}
        >
          Published ({live.length})
        </SectionHeading>
        <p className="mt-2 text-sm text-muted">Featured items lead the landing page.</p>
        <ul className="mt-5 grid gap-6 md:grid-cols-2">
          {live.map((m) => (
            <Item key={m.id} m={m} actions={[m.featured ? "unfeature" : "feature", "delete"]} />
          ))}
        </ul>
      </section>
    </div>
  );
}

const LABELS = { approve: "Approve", feature: "Approve & feature", reject: "Reject", unfeature: "Unfeature", delete: "Delete" } as const;

function Item({ m, actions }: { m: Row; actions: (keyof typeof LABELS)[] }) {
  return (
    <li className="space-y-3 rounded-sm border border-border bg-surface/40 p-3">
      <MediaGrid className="grid" items={[{ id: m.id, kind: m.kind as "image" | "youtube", src: m.url, caption: m.caption ?? "", featured: m.featured, opId: m.op?.id ?? null }]} />
      <p className="text-xs text-muted">
        {m.featured ? <span className="text-accent">Featured · </span> : null}
        {m.submitter ? (
          <Link href={`/members/${m.submitter.id}`} className="hover:text-text">{m.submitter.callsign ?? m.submitter.discord_name}</Link>
        ) : "Leadership"}
        {m.op ? <> · <Link href={`/ops/${m.op.id}`} className="hover:text-text">{m.op.name}</Link></> : null}
      </p>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <ActionForm
            key={a}
            action={moderateMedia}
            submitLabel={a === "feature" && m.status === "approved" ? "Feature" : LABELS[a]}
            buttonClassName={a === "approve" || a === "feature" ? "btn-primary px-3 py-1.5 text-sm" : "btn-ghost px-3 py-1.5 text-sm"}
            className="!space-y-0"
            confirmMessage={a === "delete" ? "Delete this item for good?" : undefined}
            toast
          >
            <input type="hidden" name="media_id" value={m.id} />
            <input type="hidden" name="decision" value={a} />
          </ActionForm>
        ))}
      </div>
    </li>
  );
}
