import type { Metadata } from "next";
import { RequireTier } from "@/app/admin/guard";
import { commsName } from "@/content/nav";

export const metadata: Metadata = { title: commsName };

// The channel list is in the layout; on wide screens this fills the pane
// until a channel is picked.
export default function CommsPage() {
  return (
    <RequireTier min="member" next="/comms">
      {() => (
        <div className="comms-pane-in flex flex-1 flex-col items-center justify-center px-8 text-center">
          <p className="eyebrow">Pick a channel</p>
          <p className="display mt-2 text-3xl">Every op and squad has its own channel</p>
          <p className="mt-3 max-w-md text-sm text-muted">
            An op&apos;s channel opens when it&apos;s published and closes after it&apos;s done. Type @ and a callsign to get someone&apos;s attention; it lands in their inbox.
          </p>
        </div>
      )}
    </RequireTier>
  );
}
