import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { commentRequest, decideRequest, triageRequest, withdrawRequest } from "@/app/hq/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { BannerSkeleton, PageBanner } from "@/components/page-banner";
import { LocalTime } from "@/components/local-time";
import { RequestBadge } from "@/components/request-badge";
import type { CurrentProfile } from "@/lib/auth";
import { getOrbat, slotIndex } from "@/lib/roster";
import { getRequest, getStaff, kinds, openStatuses, personName, shops, staffShops, type RequestRow } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Request" };

export default function RequestPage({ params, searchParams }: PageProps<"/hq/requests/[id]">) {
  return (
    <Suspense fallback={<BannerSkeleton />}>
      <RequireTier min="member" next="/hq">
        {(viewer) => <Request params={params} searchParams={searchParams} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

async function Request({
  params,
  searchParams,
  viewer,
}: Pick<PageProps<"/hq/requests/[id]">, "params" | "searchParams"> & { viewer: CurrentProfile }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [found, staff, { sent }] = await Promise.all([getRequest(id), getStaff(), searchParams]);
  if (!found) notFound();
  const { request: r, comments } = found;
  const isStaff = staffShops(viewer, staff).includes(r.shop);
  const isRequester = r.requester?.id === viewer.id;
  const isOpen = openStatuses.includes(r.status);
  const shop = shops[r.shop];

  const fromQueue = isStaff && !isRequester;
  return (
    <>
      <PageBanner
        wallpaper={wallpaperNamed(shop.art)}
        eyebrow={<>{shop.code} · {kinds[r.kind].label} · #{r.id}</>}
        title={r.subject}
        back={fromQueue ? { href: `/hq/${r.shop}`, label: `${shop.code} queue` } : { href: "/hq#mine", label: "HQ" }}
        aside={<RequestBadge status={r.status} />}
      >
        <p className="text-muted">
          {personName(r.requester)} · opened <LocalTime iso={r.created_at} withZone={false} />
          {r.assignee ? <> · handled by {personName(r.assignee)}</> : null}
        </p>
      </PageBanner>
      <div className="mx-auto max-w-3xl px-5 py-10">
        {sent ? (
          <p role="status" className="mb-6 rounded-sm border border-ok/40 bg-ok/10 px-4 py-3 text-sm">
            Sent to {shop.code}. Their staff have been told; replies appear below.
          </p>
        ) : null}

        <div className="card space-y-4 p-5">
          <Payload request={r} />
          {r.details ? <p className="whitespace-pre-line leading-relaxed">{r.details}</p> : <p className="text-muted">No details given.</p>}
          {r.decided_at ? (
            <div className="border-t border-border pt-4">
              <p className="label-mono text-muted">Decision</p>
              <p className="mt-1">
                <span className={r.status === "approved" ? "text-ok" : "text-text"}>{r.outcome}</span>{" "}
                <span className="text-sm text-muted">{personName(r.decider)} · <LocalTime iso={r.decided_at} withZone={false} /></span>
              </p>
              {r.decision_note ? <p className="mt-2 whitespace-pre-line text-muted">{r.decision_note}</p> : null}
            </div>
          ) : null}
        </div>

        {isStaff && isOpen ? <StaffPanel request={r} viewer={viewer} isRequester={isRequester} /> : null}

        <section aria-labelledby="thread" className="mt-10">
          <h2 id="thread" className="display text-xl">Thread</h2>
          {comments.length === 0 ? <p className="mt-3 text-sm text-muted">No messages yet.</p> : (
            <ol className="mt-4 space-y-3">
              {comments.map((c) => (
                <li key={c.id} className={`rounded-sm border p-4 ${c.internal ? "border-warn/40 bg-warn/5" : "border-border bg-surface"}`}>
                  <p className="text-xs text-muted">
                    <span className="text-text">{personName(c.author)}</span>
                    {c.author?.id === r.requester?.id ? " (requester)" : ""} · <LocalTime iso={c.created_at} withZone={false} />
                    {c.internal ? <span className="ml-2 font-mono uppercase tracking-wider text-warn">Staff only</span> : null}
                  </p>
                  <p className="mt-2 whitespace-pre-line">{c.body}</p>
                </li>
              ))}
            </ol>
          )}
          {isOpen || isStaff ? (
            <ActionForm action={commentRequest} submitLabel="Post" className="mt-5">
              <input type="hidden" name="request_id" value={r.id} />
              <label htmlFor="body" className="sr-only">Message</label>
              <textarea id="body" name="body" rows={3} maxLength={2000} required className={inputClass}
                placeholder={isStaff && !isRequester ? "Reply to the member, or tick below for a staff-only note" : "Add information or ask a question"} />
              {isStaff ? (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <input type="checkbox" name="internal" className="accent-[var(--color-accent)]" /> Staff-only note
                </label>
              ) : null}
            </ActionForm>
          ) : null}
        </section>

        {isRequester && isOpen ? (
          <div className="mt-10 border-t border-border pt-6">
            <ActionForm action={withdrawRequest} submitLabel="Withdraw request" confirmMessage="Withdraw this request?" buttonClassName="btn-ghost px-4 py-2 text-muted">
              <input type="hidden" name="request_id" value={r.id} />
            </ActionForm>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** What the request asks for, in words: the slot, status, rank or qualification. */
async function Payload({ request: r }: { request: RequestRow }) {
  const p = r.payload;
  let what: string | null = null;
  if (p.slot_id) {
    const orbat = await getOrbat();
    const slot = orbat ? slotIndex(orbat).bySlot.get(p.slot_id) : undefined;
    what = slot ? `${slot.slot.title ?? slot.slot.roleName} (${slot.slot.roleCode}), ${slot.label}${slot.slot.holder && slot.slot.holder.id !== r.requester?.id ? ". Now taken." : ""}` : "A slot that no longer exists";
  } else if (p.status) {
    what = { reserve: "Move to the reserve", active: "Return to active duty", discharged: "Leave the unit" }[p.status] ?? p.status;
  } else if (p.rank_id || p.qualification_id) {
    const supabase = await createClient();
    if (p.rank_id) {
      const { data } = await supabase!.from("ranks").select("code, name").eq("id", p.rank_id).maybeSingle();
      what = data ? `Review for ${data.name} (${data.code})` : null;
    } else {
      const { data } = await supabase!.from("qualifications").select("code, name").eq("id", p.qualification_id!).maybeSingle();
      what = data ? `${data.name} (${data.code})` : null;
    }
  }
  if (!what) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-3">
      <span className="label-mono text-muted">Asking for</span>
      <span className="font-medium">{what}</span>
    </p>
  );
}

function StaffPanel({ request: r, viewer, isRequester }: { request: RequestRow; viewer: CurrentProfile; isRequester: boolean }) {
  const admin = viewer.tier === "admin";
  const needsCommand = r.kind === "status" || r.status === "escalated";
  const canDecide = (admin || !needsCommand) && (!isRequester || admin);
  return (
    <section aria-labelledby="staff" className="mt-6 rounded-sm border border-accent/30 bg-accent/5 p-5">
      <h2 id="staff" className="label-mono text-accent">Staff actions</h2>
      <div className="mt-3 flex flex-wrap gap-3">
        {r.assignee?.id !== viewer.id ? (
          <ActionForm action={triageRequest} submitLabel="Take it" toast>
            <input type="hidden" name="request_id" value={r.id} />
            <input type="hidden" name="action" value="claim" />
          </ActionForm>
        ) : null}
        {r.status !== "escalated" ? (
          <ActionForm action={triageRequest} submitLabel="Send to command" toast>
            <input type="hidden" name="request_id" value={r.id} />
            <input type="hidden" name="action" value="escalate" />
          </ActionForm>
        ) : null}
      </div>
      {canDecide ? (
        <ActionForm action={decideRequest} submitLabel="Record decision" buttonClassName="btn-primary px-5 py-2" className="mt-5 border-t border-border pt-5">
          <input type="hidden" name="request_id" value={r.id} />
          <fieldset className="flex flex-wrap gap-5">
            <legend className="sr-only">Decision</legend>
            <label className="flex items-center gap-2"><input type="radio" name="decision" value="approve" defaultChecked className="accent-[var(--color-accent)]" /> Approve</label>
            <label className="flex items-center gap-2"><input type="radio" name="decision" value="deny" className="accent-[var(--color-accent)]" /> Deny or close</label>
          </fieldset>
          {kinds[r.kind].effect ? <p className="text-xs text-muted">{kinds[r.kind].effect}</p> : null}
          <label htmlFor="note" className="sr-only">Note to the member</label>
          <textarea id="note" name="note" rows={2} maxLength={1000} className={inputClass} placeholder="Note to the member (needed when denying or closing)" />
        </ActionForm>
      ) : (
        <p className="mt-4 text-sm text-muted">
          {isRequester ? "This is your own request; someone else decides it." : "Command (an admin) decides this one. Send it up, or add a staff-only note with your recommendation."}
        </p>
      )}
    </section>
  );
}
