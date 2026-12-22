// Unit comms types and constants shared by the server pages and the
// browser's live channel view.

export type ChannelKind = "platoon" | "recruits" | "mentor" | "leaders" | "squad" | "op";

export type Channel = {
  id: number;
  kind: ChannelKind;
  name: string;
  unit_id: number | null;
  /** "squad", or "hq" for the platoon HQ element. */
  unit_kind: string | null;
  op_id: number | null;
  starts_at: string | null;
  archived: boolean;
  last_at: string | null;
  unread: number;
  members: number;
};

export type Message = {
  id: number;
  channel_id: number;
  author_id: string | null;
  body: string;
  pinned: boolean;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  /** Posted by the site itself (welcomes, introductions): no author. */
  system: boolean;
};

export type Person = { id: string; name: string; rank_code: string | null; avatar_url: string | null };

export const messageColumns = "id, channel_id, author_id, body, pinned, edited_at, deleted_at, created_at, system";
export const PAGE = 60;
