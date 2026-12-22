-- The Net for new members, and mentor chats.
--
-- * The Platoon Net: every member. A welcome is posted there when someone
--   joins, so the unit can say hello.
-- * The Recruit Net: recruits, their mentors and the leadership.
-- * Mentor chats: one per recruit with a mentor, just the two of them. It
--   follows the recruit, so a new mentor picks up the conversation.
--   Messages there go to the other person's inbox (one notice until they
--   read it, not one per message).
-- * Messages from the site itself ("system" messages, no author): the
--   welcomes and the pinned introductions.
-- * Push: browsers that turned on alerts, for mentions and mentor messages
--   (sent by the site's server, see src/lib/push.ts).

-- ---------------------------------------------------------------------------
-- Notices: mentor chat messages, and which notices have been pushed
-- ---------------------------------------------------------------------------
alter table public.member_notices drop constraint member_notices_kind_check;
alter table public.member_notices add constraint member_notices_kind_check check (kind in (
  'joined', 'rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff',
  'request', 'request_reply', 'commendation', 'mentor', 'mentee',
  'op_published', 'op_changed', 'op_cancelled', 'op_slot', 'op_signup_closing',
  'swap_request', 'swap_answer', 'squad_note',
  'application', 'approval', 'shop_request', 'attendance_due', 'op_message', 'op_nudge',
  'mention', 'direct'));
alter table public.member_notices add column pushed_at timestamptz;
create index member_notices_unpushed on public.member_notices (created_at)
  where pushed_at is null and kind in ('mention', 'direct');

-- ---------------------------------------------------------------------------
-- New kinds of channel
-- ---------------------------------------------------------------------------
alter table public.comms_channels drop constraint comms_channels_kind_check;
alter table public.comms_channels add constraint comms_channels_kind_check
  check (kind in ('leaders', 'squad', 'op', 'platoon', 'recruits', 'mentor'));
alter table public.comms_channels add column member_id uuid unique references public.profiles on delete cascade;
alter table public.comms_channels drop constraint comms_channel_ref;
alter table public.comms_channels add constraint comms_channel_ref check (
  (kind in ('leaders', 'platoon', 'recruits') and unit_id is null and op_id is null and member_id is null) or
  (kind = 'squad' and unit_id is not null and op_id is null and member_id is null) or
  (kind = 'op' and op_id is not null and unit_id is null and member_id is null) or
  (kind = 'mentor' and member_id is not null and unit_id is null and op_id is null));
drop index public.comms_one_leaders;
create unique index comms_one_each on public.comms_channels (kind) where kind in ('leaders', 'platoon', 'recruits');

alter table public.comms_messages add column system boolean not null default false;

-- The recruit rank (the lowest).
create function public.recruit_rank()
returns smallint language sql stable security definer set search_path = '' as $$
  select id from public.ranks order by sort_order limit 1
$$;
revoke execute on function public.recruit_rank() from public, anon, authenticated;

-- Everyone who can read a channel (see 20270104000000_comms), now with:
--   platoon:  every member
--   recruits: recruits, their mentors, and leaders and admins
--   mentor:   the recruit and their current mentor
create or replace function public.channel_people(p_channel_id bigint)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id), '{}')
    from public.comms_channels c
    join public.profiles p on p.tier in ('member', 'leader', 'admin') and p.status <> 'discharged'
   where c.id = p_channel_id
     and case c.kind
       when 'platoon' then true
       when 'leaders' then p.tier in ('leader', 'admin')
       when 'recruits' then p.tier in ('leader', 'admin')
         or p.rank_id = public.recruit_rank()
         or p.id in (select r.mentor_id from public.profiles r
                      where r.rank_id = public.recruit_rank() and r.tier <> 'guest' and r.status <> 'discharged')
       when 'mentor' then p.id = c.member_id
         or p.id = (select m.mentor_id from public.profiles m where m.id = c.member_id)
       when 'squad' then p.tier = 'admin' or p.id in (select public.unit_members(c.unit_id))
       else p.tier in ('leader', 'admin')
         or p.id = (select o.created_by from public.operations o where o.id = c.op_id)
         or p.id in (select s.member_id from public.op_slots s where s.op_id = c.op_id and s.member_id is not null)
         or p.id in (select r.member_id from public.op_responses r where r.op_id = c.op_id and r.response = 'reserve')
     end
$$;

create or replace function public.channel_name(c public.comms_channels)
returns text language sql stable security definer set search_path = '' as $$
  select case c.kind
    when 'platoon' then 'Platoon Net'
    when 'recruits' then 'Recruit Net'
    when 'leaders' then 'Command Net'
    when 'mentor' then 'Mentor chat'
    when 'squad' then (select coalesce(u.callsign, u.name) || ' Net' from public.units u where u.id = c.unit_id)
    else (select o.name from public.operations o where o.id = c.op_id)
  end
$$;

-- A mentor chat's name for the person looking at it: the other person.
create function public.mentor_chat_name(p_mentee uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(case when auth.uid() = p_mentee
    then 'Mentor · ' || coalesce(r.code || ' ', '') || coalesce(m.callsign, m.discord_name)
    else 'Mentee · ' || coalesce(rr.code || ' ', '') || coalesce(e.callsign, e.discord_name) end, 'Mentor chat')
    from public.profiles e
    left join public.ranks rr on rr.id = e.rank_id
    left join public.profiles m on m.id = e.mentor_id
    left join public.ranks r on r.id = m.rank_id
   where e.id = p_mentee
$$;
revoke execute on function public.mentor_chat_name(uuid) from public, anon, authenticated;

create or replace function public.my_channels()
returns table (id bigint, kind text, name text, unit_id smallint, unit_kind text, op_id bigint, starts_at timestamptz,
               archived boolean, last_at timestamptz, unread integer, members integer)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind,
         case when c.kind = 'mentor' then public.mentor_chat_name(c.member_id) else public.channel_name(c) end,
         c.unit_id, u.kind::text, c.op_id, o.starts_at, c.archived_at is not null,
         (select max(m.created_at) from public.comms_messages m where m.channel_id = c.id and m.deleted_at is null),
         (select count(*)::int from public.comms_messages m
           where m.channel_id = c.id and m.deleted_at is null
             and m.author_id is distinct from auth.uid()
             and m.id > coalesce((select r.last_read_id from public.comms_reads r
                                   where r.channel_id = c.id and r.member_id = auth.uid()), 0)),
         cardinality(x.people)
    from public.comms_channels c
    cross join lateral (select public.channel_people(c.id) people) x
    left join public.operations o on o.id = c.op_id
    left join public.units u on u.id = c.unit_id
   where (c.archived_at is null or c.archived_at > now() - interval '30 days')
     and auth.uid() = any(x.people)
$$;

-- Posting: as before, and in a mentor chat the other person is told (one
-- unread notice per chat at a time).
create or replace function public.post_message(p_channel_id bigint, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_body    text := regexp_replace(p_body, '^\s+|\s+$', '', 'g');
  v_channel public.comms_channels;
  v_people  uuid[];
  v_notify  uuid[];
  v_all     boolean;
  v_from    text;
  v_id      bigint;
begin
  select * into v_channel from public.comms_channels where id = p_channel_id;
  if not found or not public.can_read_channel(p_channel_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if v_channel.archived_at is not null then
    raise exception 'This channel is archived' using errcode = '42501';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'Messages are 1 to 2000 characters' using errcode = '22023';
  end if;
  if (select count(*) from public.comms_messages
       where author_id = auth.uid() and created_at > now() - interval '30 seconds') >= 10 then
    raise exception 'Slow down: wait a few seconds before sending more' using errcode = '54000';
  end if;

  insert into public.comms_messages (channel_id, body) values (p_channel_id, v_body) returning id into v_id;
  insert into public.comms_reads (member_id, channel_id, last_read_id) values (auth.uid(), p_channel_id, v_id)
  on conflict (member_id, channel_id) do update set last_read_id = greatest(public.comms_reads.last_read_id, excluded.last_read_id);
  select coalesce(callsign, discord_name) into v_from from public.profiles where id = auth.uid();

  if v_channel.kind = 'mentor' then
    select coalesce(array_agg(m), '{}') into v_notify
      from unnest(public.channel_people(p_channel_id)) m
     where m <> auth.uid()
       and not exists (select 1 from public.member_notices n
                        where n.member_id = m and n.kind = 'direct' and n.read_at is null
                          and (n.detail->>'channel_id')::bigint = p_channel_id);
    perform public.queue_notices(v_notify, 'direct', jsonb_build_object(
      'channel_id', p_channel_id, 'message_id', v_id, 'from', v_from,
      'mentor', auth.uid() is distinct from v_channel.member_id, 'body', left(v_body, 140)));
  elsif v_body ~ '@' then
    v_people := public.channel_people(p_channel_id);
    v_all := public.is_leader() and v_body ~* '(^|[^A-Za-z0-9_])@(all|here)([^A-Za-z0-9_-]|$)';
    select coalesce(array_agg(p.id), '{}') into v_notify
      from public.profiles p
     where p.id = any(v_people) and p.id <> auth.uid()
       and (v_all or lower(coalesce(p.callsign, p.discord_name)) in (
             select lower(m[1]) from regexp_matches(v_body, '(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_-]+)', 'g') m));
    perform public.queue_notices(v_notify, 'mention', jsonb_build_object(
      'channel_id', p_channel_id, 'message_id', v_id, 'channel', public.channel_name(v_channel), 'all', v_all,
      'from', v_from, 'body', left(v_body, 140)));
  end if;
  return v_id;
end;
$$;

-- Messages from the site itself.
create function public.post_system_message(p_channel_id bigint, p_body text, p_pinned boolean default false)
returns bigint language sql security definer set search_path = '' as $$
  insert into public.comms_messages (channel_id, author_id, body, system, pinned)
  values (p_channel_id, null, p_body, true, p_pinned)
  returning id
$$;
revoke execute on function public.post_system_message(bigint, text, boolean) from public, anon, authenticated;

-- System messages can't be edited; leaders can still unpin or remove them.
create or replace function public.edit_message(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_msg  public.comms_messages;
  v_body text := regexp_replace(p_body, '^\s+|\s+$', '', 'g');
begin
  select * into v_msg from public.comms_messages where id = p_id;
  if not found or v_msg.deleted_at is not null or not public.can_read_channel(v_msg.channel_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if v_msg.system or v_msg.author_id is distinct from auth.uid() then
    raise exception 'You can only edit your own messages' using errcode = '42501';
  end if;
  if exists (select 1 from public.comms_channels where id = v_msg.channel_id and archived_at is not null) then
    raise exception 'This channel is archived' using errcode = '42501';
  end if;
  if char_length(v_body) not between 1 and 2000 then
    raise exception 'Messages are 1 to 2000 characters' using errcode = '22023';
  end if;
  if v_body is distinct from v_msg.body then
    update public.comms_messages set body = v_body, edited_at = now() where id = p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Welcomes and mentor chats
-- ---------------------------------------------------------------------------
create function public.comms_member_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name   text := coalesce((select r.code || ' ' from public.ranks r where r.id = new.rank_id), '') || coalesce(new.callsign, new.discord_name);
  v_mentor text;
  v_chat   bigint;
begin
  -- Joined: say so on the Platoon Net.
  if old.tier = 'guest' and new.tier <> 'guest' then
    perform public.post_system_message((select id from public.comms_channels where kind = 'platoon'),
      v_name || ' just joined Ravenfall. Say hello!');
  end if;
  -- No mentor any more: close the chat (it reopens with the next one).
  if new.mentor_id is null and old.mentor_id is not null then
    update public.comms_channels set archived_at = now() where kind = 'mentor' and member_id = new.id;
  end if;
  -- A new mentor: open (or hand over) the recruit's mentor chat.
  if new.mentor_id is distinct from old.mentor_id and new.mentor_id is not null and new.tier <> 'guest' then
    select coalesce(r.code || ' ', '') || coalesce(m.callsign, m.discord_name) into v_mentor
      from public.profiles m left join public.ranks r on r.id = m.rank_id where m.id = new.mentor_id;
    insert into public.comms_channels (kind, member_id) values ('mentor', new.id)
    on conflict (member_id) do update set archived_at = null
    returning id into v_chat;
    perform public.post_system_message(v_chat, case when old.mentor_id is null
      then v_mentor || ' is ' || coalesce(new.callsign, new.discord_name) || '''s mentor. This chat is just the two of you: ask anything about the unit, the game or your first ops.'
      else v_mentor || ' has taken over as mentor and can read the chat so far.' end);
  end if;
  return new;
end;
$$;
create trigger comms_member_events after update of tier, mentor_id on public.profiles
  for each row execute function public.comms_member_events();

-- ---------------------------------------------------------------------------
-- Push: browsers that turned on alerts
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references public.profiles on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://'),
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_member on public.push_subscriptions (member_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then
    raise exception 'Members only' using errcode = '42501';
  end if;
  if (select count(*) from public.push_subscriptions where member_id = auth.uid() and endpoint <> p_endpoint) >= 10 then
    delete from public.push_subscriptions where id = (
      select id from public.push_subscriptions where member_id = auth.uid() order by created_at limit 1);
  end if;
  insert into public.push_subscriptions (member_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

create function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and member_id = auth.uid()
$$;
revoke execute on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.delete_push_subscription(text) to authenticated;

-- For the server (service role): mention and mentor-chat notices from the
-- last hour not yet pushed, claimed so each goes out once.
create function public.claim_push_notices()
returns table (id bigint, member_id uuid, kind text, detail jsonb)
language sql security definer set search_path = '' as $$
  update public.member_notices n set pushed_at = now()
   where n.pushed_at is null and n.kind in ('mention', 'direct') and n.created_at > now() - interval '1 hour'
     and n.read_at is null
  returning n.id, n.member_id, n.kind, n.detail
$$;
revoke execute on function public.claim_push_notices() from public, anon, authenticated;
grant execute on function public.claim_push_notices() to service_role;

-- ---------------------------------------------------------------------------
-- The new channels
-- ---------------------------------------------------------------------------
do $$
declare
  v_platoon  bigint;
  v_recruits bigint;
  v_chat     bigint;
  r          record;
begin
  insert into public.comms_channels (kind) values ('platoon') returning id into v_platoon;
  insert into public.comms_channels (kind) values ('recruits') returning id into v_recruits;
  perform public.post_system_message(v_platoon,
    'Welcome to the Platoon Net: everyone in Ravenfall is on it. Say hello, ask questions, share clips. '
    || 'Op planning happens on each op''s net and squad business on your squad''s net. '
    || 'Type @ and a callsign to get someone''s attention; it lands in their inbox.', true);
  perform public.post_system_message(v_recruits,
    'The Recruit Net: recruits, their mentors and the leadership. No question is too basic: '
    || 'ask about the game, the handbook, getting slotted or your first op.', true);
  for r in select p.id, coalesce(p.callsign, p.discord_name) name,
                  coalesce(mr.code || ' ', '') || coalesce(m.callsign, m.discord_name) mentor
             from public.profiles p
             join public.profiles m on m.id = p.mentor_id
             left join public.ranks mr on mr.id = m.rank_id
            where p.tier <> 'guest' and p.status <> 'discharged'
  loop
    insert into public.comms_channels (kind, member_id) values ('mentor', r.id) returning id into v_chat;
    perform public.post_system_message(v_chat, r.mentor || ' is ' || r.name
      || '''s mentor. This chat is just the two of you: ask anything about the unit, the game or your first ops.');
  end loop;
end $$;
