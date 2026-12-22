"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { messageColumns, PAGE, type Message, type Person } from "@/lib/comms-shared";
import { browserClient } from "@/lib/supabase/browser";
import { markPaths } from "@/components/mark";

type Props = {
  channelId: number;
  archived: boolean;
  me: { id: string; isLeader: boolean };
  initial: Message[];
  hasMore: boolean;
  pinned: Message[];
  people: Person[];
  former: Person[];
  /** The channel's title block, drawn in the bar above the messages. */
  header: ReactNode;
  /** Whether mentions or messages here send alerts (so the server is asked to push them). */
  alerts: "mentions" | "every";
  /** Suggested first messages, offered while the channel is quiet or the reader hasn't posted. */
  starters: { label: string; text: string }[];
  /** Mentionable names of every member, to warn about mentioning someone not on this net. */
  memberNames: string[];
  /** Closed-channel wording. */
  closedNote?: string;
  /** Whether the reader has posted here before. */
  posted: boolean;
};

type Live = "connecting" | "live" | "offline";

const GROUP_MS = 5 * 60_000;
const noop = () => () => {};
/** False while rendering on the server (UTC), true in the browser (local time). */
const useLocalZone = () => useSyncExternalStore(noop, () => true, () => false);

const byId = (a: Message, b: Message) => a.id - b.id;

/**
 * A channel: its messages (live, through Supabase Realtime), the pinned
 * messages, who's in it, and the box to write in.
 */
export function ChannelView({ channelId, archived, me, initial, hasMore, pinned, people, former, header, alerts, starters, memberNames, closedNote, posted: initialPosted }: Props) {
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);
  const [sentHere, setSentHere] = useState(false);
  const [messages, setMessages] = useState(initial);
  const [pins, setPins] = useState(pinned);
  const [more, setMore] = useState(hasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [extra, setExtra] = useState<Person[]>(former);
  const [live, setLive] = useState<Live>("connecting");
  const [unseen, setUnseen] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRoster, setShowRoster] = useState(false);
  const [showPins, setShowPins] = useState(false);
  const [target, setTarget] = useState<number | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const restore = useRef<{ height: number; top: number } | null>(null);
  const lastId = useRef(initial.at(-1)?.id ?? 0);
  const readUpTo = useRef(0);
  const asked = useRef(new Set<string>());

  const everyone = useMemo(() => {
    const m = new Map<string, Person>();
    for (const p of [...extra, ...people]) m.set(p.id, p);
    return m;
  }, [people, extra]);
  const names = useMemo(() => new Set(people.map((p) => p.name.toLowerCase())), [people]);
  const myName = everyone.get(me.id)?.name.toLowerCase() ?? "";

  const nearBottom = () => {
    const el = listRef.current;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const upsert = useCallback((rows: Message[]) => {
    if (!rows.length) return;
    setMessages((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      for (const r of rows) map.set(r.id, r);
      return [...map.values()].sort(byId);
    });
    setPins((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      for (const r of rows) {
        if (r.pinned && !r.deleted_at) map.set(r.id, r);
        else if (map.has(r.id)) map.delete(r.id);
      }
      return [...map.values()].sort(byId);
    });
  }, []);

  // New or changed messages from elsewhere: follow them down if the reader
  // was at the bottom, otherwise count them on the "new messages" button.
  const incoming = useCallback(
    (rows: Message[]) => {
      const fresh = rows.filter((r) => r.id > lastId.current);
      const atBottom = nearBottom();
      stick.current = atBottom;
      if (!atBottom) setUnseen((n) => n + fresh.filter((r) => r.author_id !== me.id && !r.deleted_at).length);
      if (fresh.length) lastId.current = Math.max(lastId.current, ...fresh.map((r) => r.id));
      upsert(rows);
    },
    [me.id, upsert],
  );

  // Live updates, with a catch-up read on (re)connect and when the tab comes
  // back, so nothing sent while disconnected is missed.
  useEffect(() => {
    const sb = browserClient();
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let state: Live = "connecting";
    const catchUp = async () => {
      const { data } = await sb
        .from("comms_messages")
        .select(messageColumns)
        .eq("channel_id", channelId)
        .gt("id", lastId.current)
        .order("id")
        .limit(200);
      if (!cancelled && data?.length) incoming(data as Message[]);
    };
    void (async () => {
      await sb.realtime.setAuth();
      if (cancelled) return;
      channel = sb
        .channel(`comms-${channelId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "comms_messages", filter: `channel_id=eq.${channelId}` },
          (change) => {
            if (change.eventType !== "DELETE") incoming([change.new as Message]);
          },
        )
        .subscribe((status) => {
          if (cancelled) return;
          state = status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED" ? "offline" : state;
          setLive(state);
          if (status === "SUBSCRIBED") void catchUp();
        });
    })();
    const onVisible = () => document.visibilityState === "visible" && void catchUp();
    document.addEventListener("visibilitychange", onVisible);
    // If the live connection is down, check every 15 seconds instead.
    const poll = window.setInterval(() => state !== "live" && document.visibilityState === "visible" && void catchUp(), 15_000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(poll);
      if (channel) void sb.removeChannel(channel);
    };
  }, [channelId, incoming]);

  // Names for authors who aren't in the channel any more.
  useEffect(() => {
    const missing = [...new Set(messages.flatMap((m) => (m.author_id && !everyone.has(m.author_id) && !asked.current.has(m.author_id) ? [m.author_id] : [])))];
    if (!missing.length) return;
    missing.forEach((id) => asked.current.add(id));
    void browserClient()
      .from("profiles")
      .select("id, callsign, discord_name, avatar_url, rank:ranks(code)")
      .in("id", missing)
      .then(({ data }) => {
        const rows = (data ?? []) as unknown as { id: string; callsign: string | null; discord_name: string; avatar_url: string | null; rank: { code: string } | null }[];
        if (rows.length) setExtra((x) => [...x, ...rows.map((p) => ({ id: p.id, name: p.callsign ?? p.discord_name, rank_code: p.rank?.code ?? null, avatar_url: p.avatar_url }))]);
      });
  }, [messages, everyone]);

  // Opening the channel: jump to a linked message (#m123) or to the end.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const id = Number(window.location.hash.match(/^#m(\d+)$/)?.[1]);
    const row = id ? document.getElementById(`m${id}`) : null;
    if (row) {
      el.scrollTop = row.offsetTop - el.clientHeight / 3;
      stick.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- highlight the linked message once, on open
      setTarget(id);
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  // Keep the view in place when messages arrive or earlier ones load.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (restore.current) {
      el.scrollTop = el.scrollHeight - restore.current.height + restore.current.top;
      restore.current = null;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  // Mark as read what the reader has scrolled to the end of.
  const markRead = useCallback(() => {
    if (document.visibilityState !== "visible" || !nearBottom()) return;
    const last = lastId.current;
    if (last <= readUpTo.current) return;
    readUpTo.current = last;
    // Query builders only run once awaited or then-ed.
    browserClient()
      .rpc("mark_channel_read", { p_channel_id: channelId, p_last_id: last })
      .then(({ error }) => {
        if (error) readUpTo.current = 0;
      });
  }, [channelId]);
  useEffect(() => {
    const t = window.setTimeout(markRead, 600);
    return () => window.clearTimeout(t);
  }, [messages, markRead]);
  useEffect(() => {
    document.addEventListener("visibilitychange", markRead);
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [markRead]);

  const onScroll = () => {
    if (nearBottom()) {
      if (unseen) setUnseen(0);
      markRead();
    }
  };

  const toBottom = () => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setUnseen(0);
  };

  const loadEarlier = async () => {
    const first = messages[0]?.id;
    if (!first || loadingMore) return;
    setLoadingMore(true);
    const { data } = await browserClient()
      .from("comms_messages")
      .select(messageColumns)
      .eq("channel_id", channelId)
      .lt("id", first)
      .order("id", { ascending: false })
      .limit(PAGE + 1);
    const rows = (data ?? []) as Message[];
    const el = listRef.current;
    if (el) restore.current = { height: el.scrollHeight, top: el.scrollTop };
    stick.current = false;
    setMore(rows.length > PAGE);
    upsert(rows.slice(0, PAGE));
    setLoadingMore(false);
  };

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setError(null);
    const { error } = await fn();
    if (error) setError(error.message);
    return !error;
  };

  const send = async (body: string) => {
    const sb = browserClient();
    setError(null);
    const { data, error } = await sb.rpc("post_message", { p_channel_id: channelId, p_body: body });
    if (error) {
      setError(error.message);
      return false;
    }
    stick.current = true;
    const id = Number(data);
    lastId.current = Math.max(lastId.current, id);
    readUpTo.current = Math.max(readUpTo.current, id);
    upsert([{ id, channel_id: channelId, author_id: me.id, body: body.trim(), pinned: false, edited_at: null, deleted_at: null, created_at: new Date().toISOString(), system: false }]);
    setSentHere(true);
    // Ask the server to push any alerts this message queued (mentions, mentor messages).
    if (alerts === "every" || body.includes("@")) void fetch("/api/net/push", { method: "POST", keepalive: true }).catch(() => {});
    return true;
  };

  const find = (id: number) => messages.find((m) => m.id === id) ?? pins.find((m) => m.id === id);
  const edit = async (id: number, body: string) => {
    const ok = await run(() => browserClient().rpc("edit_message", { p_id: id, p_body: body }));
    const m = find(id);
    if (ok && m) upsert([{ ...m, body: body.trim(), edited_at: new Date().toISOString() }]);
    if (ok) setEditing(null);
  };
  const remove = async (m: Message) => {
    const own = m.author_id === me.id;
    if (!window.confirm(own ? "Delete this message?" : "Remove this message? It's logged.")) return;
    if (await run(() => browserClient().rpc("delete_message", { p_id: m.id }))) {
      upsert([{ ...m, body: "", pinned: false, deleted_at: new Date().toISOString() }]);
    }
  };
  const pin = async (m: Message, on: boolean) => {
    if (await run(() => browserClient().rpc("pin_message", { p_id: m.id, p_pinned: on }))) upsert([{ ...m, pinned: on }]);
  };

  const jump = (id: number) => {
    const el = listRef.current;
    const row = document.getElementById(`m${id}`);
    if (el && row) {
      el.scrollTo({ top: row.offsetTop - el.clientHeight / 3, behavior: "smooth" });
      setTarget(id);
      setShowPins(false);
    }
  };

  const local = useLocalZone();
  const zone = local ? undefined : "UTC";
  // Removed messages stay in state (for the read position) but aren't shown.
  const shown = useMemo(() => messages.filter((m) => !m.deleted_at), [messages]);
  // Nothing said yet by anyone but the site itself.
  const quiet = !shown.some((m) => !m.system);
  const posted = initialPosted || sentHere;

  return (
    <div className="comms-pane-in flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Title bar */}
      <div className="relative flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">{header}</div>
        <LiveBadge live={live} />
        <button
          type="button"
          onClick={() => setShowRoster((s) => !s)}
          aria-expanded={showRoster}
          className="label-mono shrink-0 rounded-sm border border-border px-2.5 py-1.5 text-muted transition-colors hover:border-accent/60 hover:text-text aria-expanded:border-accent aria-expanded:text-text"
        >
          <PeopleIcon />
          {people.length}
          <span className="sr-only sm:not-sr-only"> in channel</span>
        </button>
        {showRoster ? (
          <div className="absolute right-4 top-full z-20 mt-1 max-h-80 w-64 overflow-y-auto rounded-sm border border-border bg-surface p-2 shadow-2xl">
            <ul>
              {people.map((p) => (
                <li key={p.id} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                  <Avatar person={p} size="h-6 w-6" />
                  {p.rank_code ? <span className="font-mono text-[11px] text-accent">{p.rank_code}</span> : null}
                  <span className="truncate">{p.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Pins */}
      {pins.length ? (
        <div className="border-b border-border bg-surface/50 px-4 sm:px-5">
          <button type="button" onClick={() => setShowPins((s) => !s)} aria-expanded={showPins} className="flex w-full items-center gap-3 py-2 text-left text-sm">
            <span className="label-mono shrink-0 text-accent">Pinned {pins.length > 1 ? `(${pins.length})` : ""}</span>
            <span className="min-w-0 flex-1 truncate text-muted">{showPins ? "" : pins.at(-1)!.body}</span>
            <span aria-hidden className={`text-muted transition-transform ${showPins ? "rotate-180" : ""}`}>▾</span>
          </button>
          {showPins ? (
            <ul className="max-h-60 space-y-2 overflow-y-auto pb-3">
              {[...pins].reverse().map((m) => {
                const author = m.author_id ? everyone.get(m.author_id) : undefined;
                return (
                  <li key={m.id} className="rounded-sm border border-border/80 bg-bg/60 p-3 text-sm">
                    <p className="label-mono text-muted">
                      {m.system ? "Ravenfall" : (author?.name ?? "Former member")} · <Clock iso={m.created_at} zone={zone} withDate />
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words">
                      <Body text={m.body} names={names} myName={myName} />
                    </p>
                    {messages.some((x) => x.id === m.id) ? (
                      <button type="button" onClick={() => jump(m.id)} className="label-mono mt-2 text-accent hover:text-accent-hover">
                        Show in channel
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* Messages */}
      <div className="relative min-h-0 flex-1">
        <div ref={listRef} onScroll={onScroll} className="relative h-full overflow-y-auto overscroll-contain py-3" aria-live="polite" aria-relevant="additions">
          {more ? (
            <div className="px-4 pb-3 text-center sm:px-5">
              <button type="button" onClick={loadEarlier} disabled={loadingMore} className="btn-ghost px-3 py-1.5 text-xs">
                {loadingMore ? "Loading…" : "Load earlier messages"}
              </button>
            </div>
          ) : shown.length ? (
            <p className="label-mono px-4 pb-4 text-center text-muted sm:px-5">Start of the channel</p>
          ) : null}
          {shown.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <p className="display text-2xl">No messages yet</p>
              <p className="mt-2 max-w-sm text-sm text-muted">
                {archived ? "Nothing was said here before it closed." : "Say hello, share the plan, or ask a question. Type @ to mention someone."}
              </p>
            </div>
          ) : (
            <ol>
              {shown.map((m, i) => {
                const prev = shown[i - 1];
                const day = dayKey(m.created_at, zone);
                const newDay = !prev || dayKey(prev.created_at, zone) !== day;
                const compact =
                  !newDay && !!prev && prev.author_id === m.author_id && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < GROUP_MS;
                return (
                  <MessageRow
                    key={m.id}
                    m={m}
                    divider={newDay ? dayLabel(m.created_at, zone) : null}
                    compact={compact}
                    author={m.author_id ? everyone.get(m.author_id) : undefined}
                    mine={m.author_id === me.id}
                    canModerate={me.isLeader}
                    archived={archived}
                    selected={selected === m.id}
                    highlighted={target === m.id}
                    editing={editing === m.id}
                    zone={zone}
                    names={names}
                    myName={myName}
                    onSelect={() => setSelected((s) => (s === m.id ? null : m.id))}
                    onEdit={() => setEditing(m.id)}
                    onCancelEdit={() => setEditing(null)}
                    onSave={(body) => edit(m.id, body)}
                    onRemove={() => remove(m)}
                    onPin={(on) => pin(m, on)}
                  />
                );
              })}
            </ol>
          )}
        </div>
        {unseen > 0 ? (
          <button type="button" onClick={toBottom} className="btn-primary absolute bottom-3 left-1/2 -translate-x-1/2 px-4 py-1.5 text-xs shadow-xl">
            {unseen} new {unseen === 1 ? "message" : "messages"} ↓
          </button>
        ) : null}
      </div>

      {/* Composer */}
      {error ? (
        <p role="alert" className="border-t border-accent/40 bg-accent/10 px-4 py-2 text-sm text-accent sm:px-5">
          {error}
        </p>
      ) : null}
      {archived ? (
        <p className="border-t border-border px-4 py-4 text-sm text-muted sm:px-5">{closedNote ?? "This op is over, so its channel is closed. It stays readable for 30 days."}</p>
      ) : (
        <>
          {starters.length && !sentHere && (quiet || !posted) ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 pt-3 sm:px-5">
              <span className="label-mono text-muted">{quiet ? "Start things off" : "Say something"}</span>
              {starters.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setSeed({ text: s.text, n: Date.now() })}
                  className="rounded-sm border border-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-accent/60 hover:text-text"
                >
                  {s.label}
                </button>
              ))}
            </div>
          ) : null}
          <Composer people={people} meId={me.id} canAll={me.isLeader} onSend={send} seed={seed} memberNames={memberNames} />
        </>
      )}
    </div>
  );
}

function LiveBadge({ live }: { live: Live }) {
  const label = live === "live" ? "Live" : live === "connecting" ? "Connecting" : "Reconnecting";
  return (
    <span className="label-mono inline-flex shrink-0 items-center gap-2 text-muted" title={live === "offline" ? "Checking for new messages every 15 seconds" : label}>
      <span className={live === "live" ? "live-dot" : "h-1.5 w-1.5 rounded-full bg-warn"} aria-hidden />
      <span className={`sr-only sm:not-sr-only ${live === "live" ? "text-ok" : "text-warn"}`}>{label}</span>
    </span>
  );
}

function Avatar({ person, size = "h-9 w-9" }: { person: Person | undefined; size?: string }) {
  return person?.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar
    <img src={person.avatar_url} alt="" className={`${size} shrink-0 rounded-sm border border-border bg-surface-2 object-cover`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-sm border border-border bg-surface-2 font-display text-sm text-muted`} aria-hidden>
      {(person?.name ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

type RowProps = {
  m: Message;
  divider: string | null;
  compact: boolean;
  author: Person | undefined;
  mine: boolean;
  canModerate: boolean;
  archived: boolean;
  selected: boolean;
  highlighted: boolean;
  editing: boolean;
  zone: string | undefined;
  names: Set<string>;
  myName: string;
  onSelect: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSave: (body: string) => void;
  onRemove: () => void;
  onPin: (on: boolean) => void;
};

function MessageRow({ m, divider, compact, author, mine, canModerate, archived, selected, highlighted, editing, zone, names, myName, onSelect, onEdit, onCancelEdit, onSave, onRemove, onPin }: RowProps) {
  const removed = !!m.deleted_at;
  const mentionsMe = !mine && !removed && mentions(m.body, myName);
  const actions = !removed && !archived && (mine || canModerate);
  return (
    <>
      {divider ? (
        <li aria-hidden className="flex items-center gap-3 px-4 pb-2 pt-4 sm:px-5">
          <span className="h-px flex-1 bg-border" />
          <span className="label-mono text-muted">{divider}</span>
          <span className="h-px flex-1 bg-border" />
        </li>
      ) : null}
      <li
        id={`m${m.id}`}
        data-selected={selected || undefined}
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest("a, button, textarea")) onSelect();
        }}
        className={`group relative px-4 sm:px-5 ${compact ? "py-0.5" : "pt-3 pb-0.5"} transition-colors hover:bg-surface/50 data-[selected]:bg-surface/50 ${
          mentionsMe ? "border-l-2 border-accent bg-accent/[0.06]" : ""
        } ${highlighted ? "comms-flash" : ""}`}
      >
        <div className="flex gap-3">
          <div className="w-9 shrink-0">
            {compact ? (
              <span className="hidden pt-0.5 text-right font-mono text-[10px] text-muted group-hover:block">
                <Clock iso={m.created_at} zone={zone} />
              </span>
            ) : (
              m.system ? <SiteMark /> : <Avatar person={author} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            {compact ? null : (
              <p className="flex items-baseline gap-2">
                {author?.rank_code ? <span className="font-mono text-[11px] text-accent">{author.rank_code}</span> : null}
                <span className={`font-display text-sm font-semibold uppercase tracking-[0.1em] ${m.system ? "text-accent" : ""}`}>{m.system ? "Ravenfall" : (author?.name ?? "Former member")}</span>
                <span className="font-mono text-[11px] text-muted">
                  <Clock iso={m.created_at} zone={zone} />
                </span>
                {m.pinned ? <span className="label-mono text-accent">Pinned</span> : null}
              </p>
            )}
            {editing ? (
              <EditBox initial={m.body} onCancel={onCancelEdit} onSave={onSave} />
            ) : removed ? (
              <p className="text-sm italic text-muted">Message removed</p>
            ) : (
              <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                <Body text={m.body} names={names} myName={myName} />
                {m.edited_at ? <span className="ml-1.5 font-mono text-[10px] text-muted">(edited)</span> : null}
              </p>
            )}
          </div>
        </div>
        {actions && !editing ? (
          <div className="absolute right-3 top-1 hidden gap-1 rounded-sm border border-border bg-surface p-0.5 shadow-lg group-hover:flex group-focus-within:flex group-data-[selected]:flex">
            {mine ? <Act onClick={onEdit}>Edit</Act> : null}
            {canModerate ? <Act onClick={() => onPin(!m.pinned)}>{m.pinned ? "Unpin" : "Pin"}</Act> : null}
            <Act onClick={onRemove}>{mine ? "Delete" : "Remove"}</Act>
          </div>
        ) : null}
      </li>
    </>
  );
}

function Act({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="label-mono rounded-sm px-2 py-1 text-muted transition-colors hover:bg-surface-2 hover:text-text">
      {children}
    </button>
  );
}

function EditBox({ initial, onCancel, onSave }: { initial: string; onCancel: () => void; onSave: (body: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <div className="mt-1">
      <textarea
        autoFocus
        value={text}
        maxLength={2000}
        rows={Math.min(8, text.split("\n").length + 1)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (text.trim()) onSave(text);
          }
        }}
        aria-label="Edit message"
        className="w-full resize-none rounded-sm border border-border bg-bg px-3 py-2 text-[15px] focus:border-accent focus:outline-none"
      />
      <p className="mt-1 flex gap-3 text-xs text-muted">
        <button type="button" onClick={() => text.trim() && onSave(text)} className="text-accent hover:text-accent-hover">
          Save
        </button>
        <button type="button" onClick={onCancel} className="hover:text-text">
          Cancel
        </button>
        <span>Enter to save, Esc to cancel</span>
      </p>
    </div>
  );
}

/** The box to write in: Enter sends, Shift+Enter adds a line, @ suggests people. */
function Composer({
  people,
  meId,
  canAll,
  onSend,
  seed,
  memberNames,
}: {
  people: Person[];
  meId: string;
  canAll: boolean;
  onSend: (body: string) => Promise<boolean>;
  seed: { text: string; n: number } | null;
  memberNames: string[];
}) {
  const [text, setText] = useState("");
  // A starter was picked: put it in the box, ready to finish and send.
  const [seenSeed, setSeenSeed] = useState(seed?.n);
  if (seed && seed.n !== seenSeed) {
    setSeenSeed(seed.n);
    setText(seed.text);
  }
  // Mentions of members who aren't on this net: they won't be told.
  const offNet = useMemo(() => {
    const here = new Set(people.map((p) => p.name.toLowerCase()));
    const known = new Map(memberNames.map((n) => [n.toLowerCase(), n]));
    const out = new Set<string>();
    for (const m of text.matchAll(/(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_-]+)/g)) {
      const k = m[1].toLowerCase();
      if (!here.has(k) && known.has(k)) out.add(known.get(k)!);
    }
    return [...out];
  }, [text, people, memberNames]);
  const [sending, setSending] = useState(false);
  const [suggest, setSuggest] = useState<{ start: number; query: string; index: number } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!seed || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [seed]);

  const options = useMemo(() => {
    if (!suggest) return [];
    const q = suggest.query.toLowerCase();
    const named = people.filter((p) => p.id !== meId && /^[A-Za-z0-9_-]+$/.test(p.name) && p.name.toLowerCase().startsWith(q));
    const all = canAll && "all".startsWith(q) ? [{ id: "all", name: "all", rank_code: null, avatar_url: null, note: "Everyone in the channel" }] : [];
    return [...all, ...named].slice(0, 6) as (Person & { note?: string })[];
  }, [suggest, people, meId, canAll]);

  const look = (value: string, caret: number) => {
    const m = value.slice(0, caret).match(/(^|[^A-Za-z0-9_])@([A-Za-z0-9_-]*)$/);
    setSuggest(m ? { start: caret - m[2].length - 1, query: m[2], index: 0 } : null);
  };

  const pick = (name: string) => {
    const el = box.current;
    if (!el || !suggest) return;
    const caret = el.selectionStart;
    const next = `${text.slice(0, suggest.start)}@${name} ${text.slice(caret)}`;
    const at = suggest.start + name.length + 2;
    setText(next);
    setSuggest(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at, at);
    });
  };

  const submit = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    const ok = await onSend(text);
    setSending(false);
    if (ok) {
      setText("");
      setSuggest(null);
      box.current?.focus();
    }
  };

  // Grow with the text, up to about eight lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  return (
    <div className="relative border-t border-border bg-bg px-4 py-3 sm:px-5">
      {suggest && options.length ? (
        <ul role="listbox" aria-label="People" className="absolute bottom-full left-4 z-20 mb-1 w-64 overflow-hidden rounded-sm border border-border bg-surface shadow-2xl sm:left-5">
          {options.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === suggest.index}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p.name);
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${i === suggest.index ? "bg-surface-2 text-text" : "text-muted"}`}
              >
                {p.rank_code ? <span className="font-mono text-[11px] text-accent">{p.rank_code}</span> : null}
                <span>@{p.name}</span>
                {p.note ? <span className="ml-auto text-xs text-muted">{p.note}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-end gap-2">
        <textarea
          ref={box}
          value={text}
          rows={1}
          maxLength={2000}
          placeholder="Message the channel"
          aria-label="Message"
          onChange={(e) => {
            setText(e.target.value);
            look(e.target.value, e.target.selectionStart);
          }}
          onClick={(e) => look(text, e.currentTarget.selectionStart)}
          onBlur={() => setSuggest(null)}
          onKeyDown={(e) => {
            if (suggest && options.length) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const d = e.key === "ArrowDown" ? 1 : -1;
                setSuggest({ ...suggest, index: (suggest.index + d + options.length) % options.length });
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pick(options[suggest.index].name);
                return;
              }
              if (e.key === "Escape") {
                setSuggest(null);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          className="max-h-[200px] min-h-[42px] flex-1 resize-none rounded-sm border border-border bg-surface/60 px-3 py-2.5 text-[15px] leading-snug placeholder:text-muted/70 focus:border-accent focus:outline-none"
        />
        <button type="button" onClick={submit} disabled={sending || !text.trim()} className="btn-primary h-[42px] shrink-0 px-4 disabled:opacity-40">
          Send
        </button>
      </div>
      {offNet.length ? (
        <p className="mt-1.5 text-xs text-warn">
          {offNet.join(", ")} {offNet.length === 1 ? "isn't" : "aren't"} on this net, so {offNet.length === 1 ? "they" : "they"} won&apos;t be told.
        </p>
      ) : null}
      <p className="mt-1.5 hidden text-[11px] text-muted sm:block">
        Enter to send · Shift+Enter for a new line · @ to mention{canAll ? " · @all tells everyone here" : ""}
        {text.length > 1800 ? <span className="ml-2 text-warn">{2000 - text.length} left</span> : null}
      </p>
    </div>
  );
}

const token = /https?:\/\/[^\s]+|@[A-Za-z0-9_-]+/g;

/** Whether a message mentions a name (or everyone). */
function mentions(text: string, name: string) {
  for (const m of text.matchAll(token)) {
    if (m[0][0] !== "@" || (m.index > 0 && /[A-Za-z0-9_]/.test(text[m.index - 1]))) continue;
    const who = m[0].slice(1).toLowerCase();
    if (who === name || who === "all" || who === "here") return true;
  }
  return false;
}

/** Message text with links and mentions marked up. */
function Body({ text, names, myName }: { text: string; names: Set<string>; myName: string }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(token)) {
    let raw = m[0];
    const i = m.index;
    if (raw[0] === "@") {
      if (i > 0 && /[A-Za-z0-9_]/.test(text[i - 1])) continue;
      const who = raw.slice(1).toLowerCase();
      if (!names.has(who) && who !== "all" && who !== "here") continue;
      out.push(text.slice(at, i));
      out.push(
        <span key={i} className={`rounded-sm px-0.5 font-medium ${who === myName || who === "all" || who === "here" ? "bg-accent/20 text-accent" : "text-accent"}`}>
          {raw}
        </span>,
      );
      at = i + raw.length;
    } else {
      raw = raw.replace(/[.,:;!?)\]"']+$/, "");
      out.push(text.slice(at, i));
      out.push(
        <a key={i} href={raw} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline decoration-accent/40 underline-offset-2 hover:text-accent-hover">
          {raw}
        </a>,
      );
      at = i + raw.length;
    }
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

function Clock({ iso, zone, withDate = false }: { iso: string; zone: string | undefined; withDate?: boolean }) {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(d);
  const text = withDate ? `${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: zone }).format(d)}, ${time}` : time;
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}

function dayKey(iso: string, zone: string | undefined) {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).format(new Date(iso));
}

function dayLabel(iso: string, zone: string | undefined) {
  const key = dayKey(iso, zone);
  const now = new Date();
  if (key === dayKey(now.toISOString(), zone)) return "Today";
  if (key === dayKey(new Date(now.getTime() - 864e5).toISOString(), zone)) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: zone }).format(new Date(iso));
}

function PeopleIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden className="mr-1.5 inline-block align-[-1px]">
      <circle cx="6" cy="5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.5 14c0-2.5 2-4.2 4.5-4.2s4.5 1.7 4.5 4.2M11 3.2a2.4 2.4 0 0 1 0 4.4M12.5 9.9c1.3.6 2 1.9 2 4.1" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** The site's own mark, for messages from Ravenfall itself. */
function SiteMark() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-accent/50 bg-accent/10" aria-hidden>
      <svg width="18" height="18" viewBox="0 0 32 32">
        {markPaths.map((d) => (
          <path key={d} d={d} fill="var(--color-accent)" />
        ))}
      </svg>
    </span>
  );
}
