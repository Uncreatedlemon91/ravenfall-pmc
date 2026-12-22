import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RequireTier } from "@/app/admin/guard";
import { ChannelView } from "@/components/comms/channel-view";
import { LocalTime } from "@/components/local-time";
import { commsName } from "@/content/nav";
import { hasTier, type CurrentProfile } from "@/lib/auth";
import { getChannel, myChannels, type Channel } from "@/lib/comms";
import { CommsFrame, CommsSkeleton } from "../frame";

export const metadata: Metadata = { title: commsName };

export default function ChannelPage({ params }: PageProps<"/comms/[id]">) {
  return (
    <Suspense fallback={<CommsSkeleton />}>
      <RequireTier min="member" next="/comms">
        {(viewer) => <ChannelScreen params={params} viewer={viewer} />}
      </RequireTier>
    </Suspense>
  );
}

async function ChannelScreen({ params, viewer }: { params: PageProps<"/comms/[id]">["params"]; viewer: CurrentProfile }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [channels, data] = await Promise.all([myChannels(), getChannel(id)]);
  const channel = channels.find((c) => c.id === id);
  if (!channel || !data) notFound();
  const leader = hasTier(viewer, "leader");

  return (
    <CommsFrame channels={channels} active={id}>
      <ChannelView
        key={id}
        channelId={id}
        archived={channel.archived}
        me={{ id: viewer.id, isLeader: leader }}
        initial={data.messages}
        hasMore={data.hasMore}
        pinned={data.pinned}
        people={data.people}
        former={data.former}
        header={<Title channel={channel} />}
        alerts={channel.kind === "mentor" ? "every" : "mentions"}
        starters={startersFor(channel, leader)}
        memberNames={data.memberNames}
        posted={data.posted}
        closedNote={channel.kind === "mentor" ? "This mentor chat is closed. It reopens when leadership assigns a new mentor." : undefined}
      />
    </CommsFrame>
  );
}

/** Suggested first messages: a plan, a kit check and a roll call from leaders, a hello from everyone. */
function startersFor(c: Channel, leader: boolean): { label: string; text: string }[] {
  if (c.kind === "op" && leader) {
    return [
      { label: "Post the plan", text: "Plan for this op: " },
      { label: "Kit check", text: "Kit check before we step off: check your loadout matches your slot and you have spare mags. Reply ✓ when ready." },
      { label: "Who's on?", text: "@all Roll call: who's confirmed for this one? Reply here so we can fill gaps." },
    ];
  }
  if (c.kind === "squad" && leader) {
    return [
      { label: "Who's on?", text: "@all Who's around for the next op? Reply here." },
      { label: "Say hello", text: "Hey squad, " },
    ];
  }
  if (c.kind === "mentor") return [{ label: "Say hello", text: "Hi! " }, { label: "Ask a question", text: "Quick question: " }];
  if (c.kind === "recruits") return [{ label: "Say hello", text: "Hi all, new here. " }, { label: "Ask a question", text: "Question: " }];
  if (c.kind === "platoon") return [{ label: "Say hello", text: "Hey everyone, " }];
  return [{ label: "Say hello", text: "Hey all, " }];
}

function Title({ channel: c }: { channel: Channel }) {
  return (
    <div className="flex items-center gap-3">
      <Link href="/comms" aria-label="All channels" className="-ml-1 px-1 text-xl leading-none text-muted hover:text-text lg:hidden">
        ←
      </Link>
      <div className="min-w-0">
        <h2 className="display truncate text-xl">{c.name}</h2>
        <p className="truncate text-xs text-muted">
          {c.kind === "op" ? (
            <>
              {c.archived ? "Closed · " : ""}
              {c.starts_at ? <LocalTime iso={c.starts_at} /> : null} ·{" "}
              <Link href={`/ops/${c.op_id}`} className="text-accent hover:text-accent-hover">
                Briefing and ORBAT
              </Link>
            </>
          ) : c.kind === "squad" ? (
            <>
              Everyone slotted {c.unit_kind === "hq" ? "in the HQ element" : "in the squad"} ·{" "}
              <Link href={c.unit_kind === "hq" ? "/orbat" : `/squads/${c.unit_id}`} className="text-accent hover:text-accent-hover">
                {c.unit_kind === "hq" ? "ORBAT" : "Squad page"}
              </Link>
            </>
          ) : c.kind === "platoon" ? (
            "Everyone in Ravenfall"
          ) : c.kind === "recruits" ? (
            "Recruits, their mentors and the leadership"
          ) : c.kind === "mentor" ? (
            c.archived ? "Closed" : "Private: just the two of you"
          ) : (
            "Leaders and admins only"
          )}
        </p>
      </div>
    </div>
  );
}
