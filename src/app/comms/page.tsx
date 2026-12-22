import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { commsName } from "@/content/nav";
import { myChannels } from "@/lib/comms";
import { CommsFrame, CommsSkeleton } from "./frame";

export const metadata: Metadata = { title: commsName };

export default function CommsPage() {
  return (
    <Suspense fallback={<CommsSkeleton />}>
      <RequireTier min="member" next="/comms">
        {() => <Comms />}
      </RequireTier>
    </Suspense>
  );
}

async function Comms() {
  const channels = await myChannels();
  return (
    <CommsFrame channels={channels}>
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <p className="eyebrow">Pick a channel</p>
        <p className="display mt-2 text-3xl">Every op and squad has its own channel</p>
        <p className="mt-3 max-w-md text-sm text-muted">
          An op&apos;s channel opens when it&apos;s published and closes after it&apos;s done. Type @ and a callsign to get someone&apos;s attention; it lands in their inbox.
        </p>
      </div>
    </CommsFrame>
  );
}
