import Link from "next/link";
import { setMentor } from "@/app/members/actions";
import { ActionForm, inputClass } from "@/components/action-form";
import { Panel } from "@/components/member-record";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Person = { id: string; callsign: string | null; discord_name: string; ranks: { code: string } | null };
const label = (p: Person) => `${p.ranks?.code ?? ""} ${p.callsign ?? p.discord_name}`.trim();

/** Mentor and commendations received, shown under a member's record. */
export async function MemberExtras({ memberId, viewer }: { memberId: string; viewer: CurrentProfile }) {
  const supabase = await createClient();
  if (!supabase) return null;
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

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Panel title="Mentor" subtitle="A leader who helps them through their first weeks.">
        {mentor ? (
          <Link href={`/members/${mentor.id}`} className="font-medium hover:text-accent-hover">{label(mentor)}</Link>
        ) : (
          <p className="text-sm text-muted">None assigned.</p>
        )}
        {isLeader && memberId !== viewer.id ? (
          <ActionForm action={setMentor} submitLabel="Save" className="mt-4 flex flex-wrap items-center gap-3 !space-y-0" toast>
            <input type="hidden" name="member_id" value={memberId} />
            <select name="mentor_id" defaultValue={me?.mentor_id ?? ""} aria-label="Mentor" className={`${inputClass} w-auto min-w-48`}>
              <option value="">No mentor</option>
              {(leaders ?? []).filter((l) => l.id !== memberId).map((l) => (
                <option key={l.id} value={l.id}>{label(l)}</option>
              ))}
            </select>
          </ActionForm>
        ) : null}
      </Panel>

      <Panel title="Commendations" subtitle="From teammates after ops.">
        {(kudos ?? []).length ? (
          <ul className="space-y-3 text-sm">
            {(kudos ?? []).map((k) => (
              <li key={k.id}>
                <p>&ldquo;{k.note}&rdquo;</p>
                <p className="mt-0.5 text-xs text-muted">
                  {k.from ? label(k.from) : "Member"}
                  {k.op ? (
                    <> · <Link href={`/ops/${k.op.id}`} className="hover:text-text">{k.op.name}</Link></>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">None yet.</p>
        )}
      </Panel>
    </div>
  );
}
