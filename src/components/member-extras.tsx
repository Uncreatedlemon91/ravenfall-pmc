import Link from "next/link";
import { setMentor } from "@/app/members/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import type { RecordSection } from "@/components/member-record";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Person = { id: string; callsign: string | null; discord_name: string; ranks: { code: string } | null };
const label = (p: Person) => `${p.ranks?.code ?? ""} ${p.callsign ?? p.discord_name}`.trim();

/** Commendations received and the member's mentor, as sections of their personnel file. */
export async function memberExtras(memberId: string, viewer: CurrentProfile): Promise<RecordSection[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const isLeader = hasTier(viewer, "leader");
  const [{ data: me }, { data: leaders }, { data: kudos }] = await Promise.all([
    supabase.from("profiles").select("mentor_id").eq("id", memberId).maybeSingle<{ mentor_id: string | null }>(),
    supabase
      .from("profiles")
      .select("id, callsign, discord_name, ranks(code)")
      .in("tier", ["leader", "admin"])
      .neq("status", "discharged")
      .overrideTypes<Person[], { merge: false }>(),
    supabase
      .from("commendations")
      .select("id, note, created_at, op:operations(id, name), from:profiles!commendations_from_id_fkey(id, callsign, discord_name, ranks(code))")
      .eq("to_id", memberId)
      .order("created_at", { ascending: false })
      .limit(10)
      .overrideTypes<{ id: number; note: string; created_at: string; op: { id: number; name: string } | null; from: Person | null }[], { merge: false }>(),
  ]);
  const mentor = (leaders ?? []).find((l) => l.id === me?.mentor_id);
  // The mentor (or the recruit) can jump into their private chat from here.
  const { data: chat } =
    me?.mentor_id && (viewer.id === me.mentor_id || viewer.id === memberId)
      ? await supabase.from("comms_channels").select("id").eq("kind", "mentor").eq("member_id", memberId).is("archived_at", null).maybeSingle<{ id: number }>()
      : { data: null };

  return [
    {
      id: "commendations",
      title: "Commendations",
      subtitle: "From teammates after ops.",
      node: (kudos ?? []).length ? (
        <ul className="space-y-3">
          {(kudos ?? []).map((k) => (
            <li key={k.id} className="rounded-sm border-l-2 border-accent/60 bg-surface/50 px-4 py-3 text-sm">
              <p>&ldquo;{k.note}&rdquo;</p>
              <p className="mt-1 text-xs text-muted">
                {k.from ? <Link href={`/members/${k.from.id}`} className="hover:text-text">{label(k.from)}</Link> : "Member"}
                {k.op ? (
                  <> · <Link href={`/ops/${k.op.id}`} className="hover:text-text">{k.op.name}</Link></>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">None yet.</p>
      ),
    },
    {
      id: "mentor",
      title: "Mentor",
      subtitle: "A leader who helps them through their first weeks.",
      node: (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {mentor ? (
            <Link href={`/members/${mentor.id}`} className="font-display text-xl font-semibold uppercase tracking-wide hover:text-accent-hover">
              {label(mentor)}
            </Link>
          ) : (
            <p className="text-sm text-muted">None assigned.</p>
          )}
          {chat ? (
            <Link href={`/comms/${chat.id}`} className="btn-primary px-4 py-2">
              {viewer.id === memberId ? "Message your mentor" : "Mentor chat"}
            </Link>
          ) : null}
          {isLeader && memberId !== viewer.id ? (
            <ActionForm action={setMentor} submitLabel="Save" className="flex flex-wrap items-center gap-3 !space-y-0" toast>
              <input type="hidden" name="member_id" value={memberId} />
              <select name="mentor_id" defaultValue={me?.mentor_id ?? ""} aria-label="Mentor" className={`${inputClass} w-auto min-w-48`}>
                <option value="">No mentor</option>
                {(leaders ?? []).filter((l) => l.id !== memberId).map((l) => (
                  <option key={l.id} value={l.id}>{label(l)}</option>
                ))}
              </select>
            </ActionForm>
          ) : null}
        </div>
      ),
    },
  ];
}
