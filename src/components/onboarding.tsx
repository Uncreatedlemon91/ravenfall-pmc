import Link from "next/link";
import type { CurrentProfile } from "@/lib/auth";
import { listArticles } from "@/lib/handbook";
import { channelFor } from "@/lib/comms";
import { listOps } from "@/lib/ops";
import type { MemberRecord } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";

const DAY = 86_400_000;
const SHOW_FOR_DAYS = 60;

type Step = { done: boolean; label: string; hint: string; href: string };

/**
 * A recruit's first weeks: a welcome, their mentor, and a checklist that
 * disappears once everything on it is done.
 */
export async function Onboarding({ record, viewer }: { record: MemberRecord; viewer: CurrentProfile }) {
  if (!record.joined_at) return null;
  const supabase = await createClient();
  if (!supabase) return null;
  const [{ data: me }, { data: availability }, articles, { ops, now }, platoon, mentorChat] = await Promise.all([
    supabase.from("profiles").select("mentor_id").eq("id", viewer.id).maybeSingle<{ mentor_id: string | null }>(),
    supabase.from("availability").select("hours").eq("member_id", viewer.id).maybeSingle<{ hours: number[] }>(),
    listArticles(viewer.id),
    listOps(),
    channelFor({ kind: "platoon" }),
    channelFor({ kind: "mentor" }),
  ]);
  const { count: hellos } = platoon
    ? await supabase.from("comms_messages").select("id", { count: "exact", head: true }).eq("channel_id", platoon.id).eq("author_id", viewer.id)
    : { count: 0 };
  const age = now - new Date(record.joined_at).getTime();
  if (age > SHOW_FOR_DAYS * DAY) return null;

  const required = articles.filter((a) => a.required);
  const attended = (record.attendance?.stats.attended_total ?? 0) > 0;
  const slotted = ops.some((o) => o.status === "published" && new Date(o.starts_at).getTime() > now && o.slots.some((s) => s.member_id === viewer.id));
  const steps: Step[] = [
    { done: Boolean(record.callsign), label: "Pick a callsign", hint: "How you'll be called on comms.", href: "#edit-profile" },
    { done: Boolean(record.timezone), label: "Set your time zone", hint: "So op times show in your time.", href: "#edit-profile" },
    { done: (availability?.hours.length ?? 0) > 0, label: "Mark when you can play", hint: "Leaders schedule ops around it.", href: "#availability" },
    ...(platoon
      ? [{ done: (hellos ?? 0) > 0, label: "Say hello on the Platoon Net", hint: "Introduce yourself to the unit.", href: `/comms/${platoon.id}` }]
      : []),
    ...required.map((a) => ({
      done: a.read && (a.questions === 0 || a.passed),
      label: a.questions ? `Read and pass: ${a.title}` : `Read: ${a.title}`,
      hint: a.category,
      href: `/handbook/${a.slug}`,
    })),
    {
      done: slotted || attended,
      label: "Claim a slot in your first op",
      hint: "Rifleman is the right place to start.",
      href: "/ops",
    },
    { done: attended, label: "Attend your first op", hint: "Your record starts here.", href: "/ops" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const { data: mentor } = me?.mentor_id
    ? await supabase
        .from("profiles")
        .select("id, callsign, discord_name, ranks(code)")
        .eq("id", me.mentor_id)
        .maybeSingle<{ id: string; callsign: string | null; discord_name: string; ranks: { code: string } | null }>()
    : { data: null };
  const fresh = age < 7 * DAY;

  return (
    <section aria-labelledby="welcome" className="relative overflow-hidden rounded-sm border border-accent/40 bg-surface/40 p-6">
      <span className="absolute inset-x-0 top-0 h-1 bg-accent" aria-hidden />
      <div className="grid gap-8 lg:grid-cols-[1fr_1.3fr]">
        <div>
          <p className="eyebrow">{fresh ? "Welcome aboard" : "Your first weeks"}</p>
          <h2 id="welcome" className="display mt-3 text-3xl">
            {fresh ? `Welcome to Ravenfall, ${record.callsign ?? record.discord_name}.` : "Finish getting set up"}
          </h2>
          <p className="mt-3 text-muted">
            You&apos;re a Recruit. Work through the list, get a few ops under your belt, and leadership will move you up.
          </p>
          <div className="mt-6 rounded-sm border border-border bg-surface-2/40 p-4 text-sm">
            <p className="label-mono text-muted">Your mentor</p>
            {mentor ? (
              <p className="mt-2">
                <Link href={`/members/${mentor.id}`} className="font-medium hover:text-accent-hover">
                  {mentor.ranks?.code} {mentor.callsign ?? mentor.discord_name}
                </Link>{" "}
                <span className="text-muted">is your go-to for questions.</span>
              </p>
            ) : null}
            {mentor && mentorChat ? (
              <Link href={`/comms/${mentorChat.id}`} className="btn-primary mt-3 px-4 py-2">
                Message your mentor{mentorChat.unread ? ` · ${mentorChat.unread} new` : ""}
              </Link>
            ) : null}
            {!mentor ? <p className="mt-2 text-muted">Leadership will pair you with a mentor shortly. Until then, ask anything on the Recruit Net.</p> : null}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between gap-3">
            <p className="label-mono text-muted">Checklist</p>
            <p className="font-mono text-sm"><span className="text-accent">{done}</span>/{steps.length}</p>
          </div>
          <div className="mt-2 h-1.5 rounded-sm bg-surface-2" aria-hidden>
            <div data-fill className="h-1.5 rounded-sm bg-accent transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
          </div>
          <ol className="mt-4 space-y-1">
            {steps.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className={`flex items-start gap-3 rounded-sm px-2 py-2 text-sm transition hover:bg-surface-2 ${s.done ? "text-muted" : ""}`}>
                  <span
                    aria-label={s.done ? "Done" : "To do"}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${s.done ? "border-ok bg-ok/15 text-ok" : "border-border text-transparent"}`}
                  >
                    ✓
                  </span>
                  <span>
                    <span className={s.done ? "line-through decoration-muted/60" : "font-medium"}>{s.label}</span>
                    {!s.done ? <span className="block text-xs text-muted">{s.hint}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
