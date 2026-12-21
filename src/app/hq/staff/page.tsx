import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { setStaff } from "@/app/hq/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { PageBanner } from "@/components/page-banner";
import { getStaff, hqArt, personName, shopOrder, shops } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { wallpaperNamed } from "@/lib/wallpapers";

export const metadata: Metadata = { title: "Staff posts" };

export default function StaffPage() {
  return (
    <>
      <PageBanner wallpaper={wallpaperNamed(hqArt)} eyebrow="Command" title="Staff posts" back={{ href: "/hq", label: "HQ" }}>
        <p className="text-lg text-muted">
          Staff work their shop&apos;s queue: they reply, take requests and approve transfers. Status changes, promotions and
          qualifications still need an admin. Leaders work every shop without a post.
        </p>
      </PageBanner>
      <div className="mx-auto max-w-4xl px-5 py-12">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <RequireTier min="admin" next="/hq/staff">
            {() => <Posts />}
          </RequireTier>
        </Suspense>
      </div>
    </>
  );
}

async function Posts() {
  const supabase = await createClient();
  const [staff, { data: members }] = await Promise.all([
    getStaff(),
    supabase!.from("profiles").select("id, callsign, discord_name, rank:ranks(code, sort_order)")
      .neq("tier", "guest").neq("status", "discharged").order("callsign"),
  ]);
  const people = ((members ?? []) as unknown as { id: string; callsign: string | null; discord_name: string; rank: { code: string } | null }[]);

  return (
    <div className="space-y-6">
      {shopOrder.map((s) => {
        const posts = staff.filter((x) => x.shop === s);
        return (
          <section key={s} aria-labelledby={`post-${s}`} className="card p-5">
            <h2 id={`post-${s}`} className="display text-xl"><span className="font-mono text-accent">{shops[s].code}</span> {shops[s].name}</h2>
            {posts.length ? (
              <ul className="mt-3 divide-y divide-border border-y border-border">
                {posts.map((p) => (
                  <li key={p.member.id} className="flex items-center justify-between gap-3 py-2">
                    <span>{personName(p.member)}{p.title ? <span className="text-muted"> · {p.title}</span> : null}</span>
                    <ActionForm action={setStaff} submitLabel="Remove" toast buttonClassName="text-sm text-muted hover:text-accent-hover">
                      <input type="hidden" name="member_id" value={p.member.id} />
                      <input type="hidden" name="shop" value={s} />
                      <input type="hidden" name="remove" value="1" />
                    </ActionForm>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No staff yet; leadership covers it.</p>}
            <ActionForm action={setStaff} submitLabel="Add" className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:space-y-0" toast>
              <input type="hidden" name="shop" value={s} />
              <div>
                <label htmlFor={`m-${s}`} className="label-mono mb-1.5 block text-muted">Member</label>
                <select id={`m-${s}`} name="member_id" required className={inputClass}>
                  <option value="">Choose…</option>
                  {people.map((m) => <option key={m.id} value={m.id}>{personName(m)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`t-${s}`} className="label-mono mb-1.5 block text-muted">Title</label>
                <input id={`t-${s}`} name="title" maxLength={40} placeholder={`${shops[s].code} NCOIC`} className={inputClass} />
              </div>
            </ActionForm>
          </section>
        );
      })}
    </div>
  );
}
