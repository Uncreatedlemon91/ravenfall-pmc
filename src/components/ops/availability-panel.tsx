import { AvailabilityHeatmap } from "@/components/week-grid";
import { createClient } from "@/lib/supabase/server";

/** Leaders: when members say they can play, to pick a good start time. */
export async function AvailabilityPanel({ open = true }: { open?: boolean }) {
  const supabase = await createClient();
  if (!supabase) return null;
  const [{ data }, { count }] = await Promise.all([
    supabase.rpc("availability_heatmap"),
    supabase.from("availability").select("member_id", { count: "exact", head: true }).neq("hours", "{}"),
  ]);
  const counts = Array.from({ length: 168 }, () => 0);
  for (const row of (data ?? []) as { hour: number; members: number }[]) counts[row.hour] = row.members;
  return (
    <details className="card p-5" open={open}>
      <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.18em] text-muted">
        When the platoon is free
      </summary>
      <div className="mt-4">
        <AvailabilityHeatmap counts={counts} total={count ?? 0} />
      </div>
    </details>
  );
}
