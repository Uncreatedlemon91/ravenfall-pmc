import { Suspense } from "react";
import { ChannelSidebar } from "@/components/comms/channel-sidebar";
import { getCurrentProfile, hasTier } from "@/lib/auth";
import { myChannels } from "@/lib/comms";
import { ListSkeleton, PaneSkeleton } from "./frame";

/**
 * The Net's frame: the channel list stays on screen while channels change,
 * and only the message pane swaps (see comms-pane-in in globals.css). The
 * pane's Suspense boundary lives here, so moving between channels keeps the
 * current one on screen until the next is ready instead of flashing a
 * skeleton. Fills the screen under the header; on phones the list and the
 * channel take turns.
 */
export default function CommsLayout({ children }: LayoutProps<"/comms">) {
  return (
    <div className="group/net mx-auto flex h-[calc(100dvh-4rem)] max-w-6xl lg:px-5">
      <Suspense fallback={<ListSkeleton />}>
        <Sidebar />
      </Suspense>
      {/* On phones the pane gives way while the channel list (data-list) is showing. */}
      <section className="flex min-w-0 flex-1 flex-col group-has-[[data-list]]/net:hidden lg:flex! lg:border-r lg:border-border">
        <Suspense fallback={<PaneSkeleton />}>{children}</Suspense>
      </section>
    </div>
  );
}

async function Sidebar() {
  const profile = await getCurrentProfile();
  if (!profile || !hasTier(profile, "member")) return null;
  return <ChannelSidebar channels={await myChannels()} me={profile.id} />;
}
