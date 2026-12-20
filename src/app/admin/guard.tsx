import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentProfile, hasTier, type CurrentProfile, type Tier } from "@/lib/auth";

/**
 * Renders children only for signed-in users of at least `min` tier.
 * The database enforces the same rules; this only keeps the UI honest.
 */
export async function RequireTier({
  min,
  next,
  children,
}: {
  min: Tier;
  next: string;
  children: (profile: CurrentProfile) => ReactNode;
}) {
  const profile = await getCurrentProfile();
  if (!profile) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!hasTier(profile, min)) {
    return (
      <div className="card p-6">
        <p className="display text-xl">Restricted</p>
        <p className="mt-2 text-muted">{min === "member" ? "This area is for Ravenfall members." : min === "admin" ? "This area is for the Platoon Leader and Platoon Sergeant." : "This area is for platoon leadership."}</p>
      </div>
    );
  }
  return <>{children(profile)}</>;
}
