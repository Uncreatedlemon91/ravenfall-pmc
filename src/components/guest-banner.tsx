import Link from "next/link";
import type { ApplicationStatus } from "@/lib/applications";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { HideOn } from "./hide-on";

/**
 * A strip under the header for people who signed in but are not members yet:
 * nudges them to finish applying, or tells them where their application is.
 */
export async function GuestBanner() {
  const profile = await getCurrentProfile();
  if (!profile || profile.tier !== "guest") return null;

  const supabase = await createClient();
  const { data } = await supabase!
    .from("applications")
    .select("status")
    .eq("applicant_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ status: ApplicationStatus }>();

  const status = data?.status;
  const message =
    status === "pending"
      ? { text: "Your application is with leadership. Expect a message on Discord.", link: "View status" }
      : status === "denied"
        ? { text: "Leadership has reviewed your application.", link: "See the decision" }
        : status === "approved"
          ? null
          : { text: "You're signed in. Finish your application to join the roster.", link: "Finish application" };
  if (!message) return null;

  return (
    <HideOn paths={["/apply"]}>
      <div className="border-b border-accent/30 bg-accent/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-2.5 text-sm">
          <p>
            <span className="mr-2 inline-block h-1.5 w-1.5 translate-y-[-2px] rounded-full bg-accent" aria-hidden />
            {message.text}
          </p>
          <Link href="/apply" className="font-display text-sm font-semibold uppercase tracking-[0.15em] text-accent hover:text-accent-hover">
            {message.link} →
          </Link>
        </div>
      </div>
    </HideOn>
  );
}
