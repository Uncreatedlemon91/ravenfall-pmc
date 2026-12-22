"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertsToggle } from "@/components/comms/alerts-toggle";
import { ChannelList } from "@/components/comms/channel-list";
import { commsName } from "@/content/nav";
import type { Channel } from "@/lib/comms-shared";
import { browserClient } from "@/lib/supabase/browser";

/** The open channel's id, from the address. */
export function useActiveChannel() {
  const path = usePathname();
  const m = path.match(/^\/comms\/(\d+)/);
  return m ? Number(m[1]) : undefined;
}

/**
 * The channel list down the side of The Net. It lives in the comms layout,
 * so it stays put while channels change, and keeps its unread counts fresh
 * itself: new messages elsewhere add to them live, and opening a channel
 * clears its count.
 */
export function ChannelSidebar({ channels: initial, me }: { channels: Channel[]; me: string }) {
  const active = useActiveChannel();
  const [extra, setExtra] = useState<Record<number, number>>({});
  const [seen, setSeen] = useState<Set<number>>(() => new Set());

  // Opening a channel reads it.
  const [lastActive, setLastActive] = useState(active);
  if (active !== lastActive) {
    setLastActive(active);
    if (active !== undefined) {
      setSeen((s) => new Set(s).add(active));
      setExtra((e) => ({ ...e, [active]: 0 }));
    }
  }

  // Each channel's newest message when the list was drawn: anything no newer
  // is already in its count (the live feed can replay a message that landed
  // just before it connected).
  const counted = useRef(new Map<number, number>());
  useEffect(() => {
    counted.current = new Map(initial.map((c) => [c.id, c.last_at ? Date.parse(c.last_at) : 0]));
  }, [initial]);

  useEffect(() => {
    const sb = browserClient();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    (async () => {
      await sb.realtime.setAuth();
      if (cancelled) return;
      channel = sb
        .channel("comms-sidebar")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "comms_messages" }, (change) => {
          const m = change.new as { channel_id: number; author_id: string | null; created_at: string };
          if (m.author_id === me || Date.parse(m.created_at) <= (counted.current.get(m.channel_id) ?? 0)) return;
          setExtra((e) => ({ ...e, [m.channel_id]: (e[m.channel_id] ?? 0) + 1 }));
        })
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void sb.removeChannel(channel);
    };
  }, [me]);

  const channels = useMemo(
    () =>
      initial.map((c) => ({
        ...c,
        unread: c.id === active ? 0 : (seen.has(c.id) ? 0 : c.unread) + (extra[c.id] ?? 0),
      })),
    [initial, active, seen, extra],
  );

  return (
    <aside
      key={active === undefined ? "list" : "channel"}
      data-list={active === undefined ? "" : undefined}
      className={`${active !== undefined ? "hidden lg:block" : "comms-list-in w-full"} shrink-0 overflow-y-auto px-3 py-6 lg:w-72 lg:border-r lg:border-border lg:pl-0 lg:pr-4`}
    >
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
  );
}
