import type { ReactNode } from "react";
import { AlertsToggle } from "@/components/comms/alerts-toggle";
import { ChannelList } from "@/components/comms/channel-list";
import { commsName } from "@/content/nav";
import type { Channel } from "@/lib/comms-shared";

/**
 * The comms layout: channels down the side and the open channel beside them.
 * Fills the screen under the header; on phones the list and the channel are
 * separate pages.
 */
export function CommsFrame({ channels, active, children }: { channels: Channel[]; active?: number; children: ReactNode }) {
  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] max-w-6xl lg:px-5">
      <aside className={`${active ? "hidden lg:block" : "w-full"} shrink-0 overflow-y-auto px-3 py-6 lg:w-72 lg:border-r lg:border-border lg:pl-0 lg:pr-4`}>
        <div className="px-3 pb-6">
          <p className="eyebrow">Ravenfall</p>
          <h1 className="display mt-1 text-4xl">{commsName}</h1>
        </div>
        {channels.length ? (
          <ChannelList channels={channels} active={active} />
        ) : (
          <p className="px-3 text-sm text-muted">
            You&apos;re not in any channels yet. You join your squad&apos;s channel when you&apos;re slotted in the ORBAT, and an op&apos;s channel when you sign up for it.
          </p>
        )}
        <div className="mt-8 px-3">
          <AlertsToggle />
        </div>
      </aside>
      <section className={`${active ? "flex" : "hidden lg:flex"} min-w-0 flex-1 flex-col lg:border-r lg:border-border`}>{children}</section>
    </div>
  );
}

export function CommsSkeleton() {
  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] max-w-6xl gap-6 px-5 py-6">
      <div className="hidden w-64 space-y-3 lg:block">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-10 rounded-sm bg-surface animate-scan" />
        ))}
      </div>
      <div className="flex-1 space-y-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-14 rounded-sm bg-surface animate-scan" />
        ))}
      </div>
    </div>
  );
}
