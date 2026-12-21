import { ActivityFeed } from "@/components/activity-feed";
import { getPublicActivity } from "@/lib/activity";
import { Section } from "./section";

/** Recent milestones on the landing page: proof the unit is alive. */
export async function RecentActivity() {
  const items = await getPublicActivity(8);
  if (items.length < 3) return null;
  return (
    <Section id="activity" eyebrow="Unit log" title="Recent activity">
      <div className="card max-w-2xl p-6">
        <ActivityFeed items={items} />
      </div>
    </Section>
  );
}
