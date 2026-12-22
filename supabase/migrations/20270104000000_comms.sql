-- The Net: the site's text channels (unit comms).
--
-- One channel for the leadership, one for each squad (and the platoon HQ
-- element), and one for each op. An op's channel opens when the op is
-- published and is archived (read-only) once it is completed or cancelled.
-- Who can read a channel follows the ORBAT and the op's slots, worked out
-- here so the pages, the realtime feed and mentions all agree.
--
-- Messages reach open pages through Supabase Realtime, which applies the
-- same row-level security as a normal read. Mentions (@callsign, or @all
-- from a leader) land in the notification inbox.

-- ---------------------------------------------------------------------------
-- Notification kinds
-- ---------------------------------------------------------------------------
alter table public.member_notices drop constraint member_notices_kind_check;
alter table public.member_notices add constraint member_notices_kind_check check (kind in (
  'joined', 'rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff',
  'request', 'request_reply', 'commendation', 'mentor', 'mentee',
  'op_published', 'op_changed', 'op_cancelled', 'op_slot', 'op_signup_closing',
  'swap_request', 'swap_answer', 'squad_note',
  'application', 'approval', 'shop_request', 'attendance_due', 'op_message', 'op_nudge',
  'mention'));

-- ---------------------------------------------------------------------------
-- Channels
-- ---------------------------------------------------------------------------
create table public.comms_channels (
  id          bigint generated always as identity primary key,
  kind        text not null check (kind in ('leaders', 'squad', 'op')),
  unit_id     smallint unique references public.units on delete cascade,
  op_id       bigint unique references public.operations on delete cascade,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  constraint comms_channel_ref check (
    (kind = 'leaders' and unit_id is null and op_id is null) or
    (kind = 'squad' and unit_id is not null and op_id is null) or
    (kind = 'op' and op_id is not null and unit_id is null))
);
create unique index comms_one_leaders on public.comms_channels (kind) where kind = 'leaders';

-- Everyone who can read a channel: active (not discharged) members, by kind.
--   leaders: leaders and admins
--   squad:   members slotted in the squad (or the units under it), and admins
--   op:      members slotted in the op or on its reserve list, the op's
--            author, and leaders and admins
create function public.channel_people(p_channel_id bigint)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id), '{}')
    from public.comms_channels c
    join public.profiles p on p.tier in ('member', 'leader', 'admin') and p.status <> 'discharged'
   where c.id = p_channel_id
     and case c.kind
       when 'leaders' then p.tier in ('leader', 'admin')
       when 'squad' then p.tier = 'admin' or p.id in (select public.unit_members(c.unit_id))
       else p.tier in ('leader', 'admin')
         or p.id = (select o.created_by from public.operations o where o.id = c.op_id)
         or p.id in (select s.member_id from public.op_slots s where s.op_id = c.op_id and s.member_id is not null)
         or p.id in (select r.member_id from public.op_responses r where r.op_id = c.op_id and r.response = 'reserve')
     end
$$;
revoke execute on function public.channel_people(bigint) from public, anon, authenticated;

create function public.can_read_channel(p_channel_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and auth.uid() = any(public.channel_people(p_channel_id))
$$;
revoke execute on function public.can_read_channel(bigint) from public, anon;
grant execute on function public.can_read_channel(bigint) to authenticated;

alter table public.comms_channels enable row level security;
revoke all on public.comms_channels from anon, authenticated;
grant select on public.comms_channels to authenticated;
create policy "comms_channels: people read" on public.comms_channels for select to authenticated
  using (public.can_read_channel(id));

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
create table public.comms_messages (
  id         bigint generated always as identity primary key,
  channel_id bigint not null references public.comms_channels on delete cascade,
  author_id  uuid references public.profiles on delete set null default auth.uid(),
  body       text not null,
  pinned     boolean not null default false,
  edited_at  timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint comms_body check (deleted_at is not null or char_length(body) between 1 and 2000)
);
create index comms_messages_channel on public.comms_messages (channel_id, id desc);
create index comms_messages_author on public.comms_messages (author_id, created_at desc);

alter table public.comms_messages enable row level security;
revoke all on public.comms_messages from anon, authenticated;
grant select on public.comms_messages to authenticated;
create policy "comms_messages: people read" on public.comms_messages for select to authenticated
  using (public.can_read_channel(channel_id));

-- How far each member has read in each channel.
create table public.comms_reads (
  member_id    uuid not null references public.profiles on delete cascade,
  channel_id   bigint not null references public.comms_channels on delete cascade,
  last_read_id bigint not null default 0,
  primary key (member_id, channel_id)
);
alter table public.comms_reads enable row level security;
revoke all on public.comms_reads from anon, authenticated;

-- Send open pages new and changed messages.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.comms_messages;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------
create function public.channel_name(c public.comms_channels)
returns text language sql stable security definer set search_path = '' as $$
  select case c.kind
    when 'leaders' then 'Command Net'
    when 'squad' then (select coalesce(u.callsign, u.name) || ' Net' from public.units u where u.id = c.unit_id)
    else (select o.name from public.operations o where o.id = c.op_id)
  end
$$;
revoke execute on function public.channel_name(public.comms_channels) from public, anon, authenticated;

-- The caller's channels, with unread counts. Archived op channels stay
-- listed for 30 days.
create function public.my_channels()
returns table (id bigint, kind text, name text, unit_id smallint, unit_kind text, op_id bigint, starts_at timestamptz,
               archived boolean, last_at timestamptz, unread integer, members integer)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, public.channel_name(c), c.unit_id, u.kind::text, c.op_id, o.starts_at, c.archived_at is not null,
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
revoke execute on function public.my_channels() from public, anon;
grant execute on function public.my_channels() to authenticated;

-- The people in a channel the caller can read: for mentions and the member list.
create function public.channel_roster(p_channel_id bigint)
returns table (id uuid, name text, rank_code text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(p.callsign, p.discord_name), r.code, p.avatar_url
    from public.profiles p
    left join public.ranks r on r.id = p.rank_id
   where public.can_read_channel(p_channel_id)
     and p.id = any(public.channel_people(p_channel_id))
   order by r.sort_order desc nulls last, coalesce(p.callsign, p.discord_name)
$$;
revoke execute on function public.channel_roster(bigint) from public, anon;
grant execute on function public.channel_roster(bigint) to authenticated;

create function public.mark_channel_read(p_channel_id bigint, p_last_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_read_channel(p_channel_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  insert into public.comms_reads (member_id, channel_id, last_read_id)
  values (auth.uid(), p_channel_id, greatest(p_last_id, 0))
  on conflict (member_id, channel_id) do update
    set last_read_id = greatest(public.comms_reads.last_read_id, excluded.last_read_id);
end;
$$;
revoke execute on function public.mark_channel_read(bigint, bigint) from public, anon;
grant execute on function public.mark_channel_read(bigint, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------
-- Post a message. @callsign tells that person (if they're in the channel);
-- @all from a leader tells everyone in it. At most 10 messages in 30 seconds.
create function public.post_message(p_channel_id bigint, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_body    text := regexp_replace(p_body, '^\s+|\s+$', '', 'g');
  v_channel public.comms_channels;
  v_people  uuid[];
  v_notify  uuid[];
  v_all     boolean;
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

  if v_body ~ '@' then
    v_people := public.channel_people(p_channel_id);
    v_all := public.is_leader() and v_body ~* '(^|[^A-Za-z0-9_])@(all|here)([^A-Za-z0-9_-]|$)';
    select coalesce(array_agg(p.id), '{}') into v_notify
      from public.profiles p
     where p.id = any(v_people) and p.id <> auth.uid()
       and (v_all or lower(coalesce(p.callsign, p.discord_name)) in (
             select lower(m[1]) from regexp_matches(v_body, '(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_-]+)', 'g') m));
    perform public.queue_notices(v_notify, 'mention', jsonb_build_object(
      'channel_id', p_channel_id, 'message_id', v_id, 'channel', public.channel_name(v_channel), 'all', v_all,
      'from', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid()),
      'body', left(v_body, 140)));
  end if;
  return v_id;
end;
$$;
revoke execute on function public.post_message(bigint, text) from public, anon;
grant execute on function public.post_message(bigint, text) to authenticated;

-- Authors can edit their own messages while the channel is open.
create function public.edit_message(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_msg  public.comms_messages;
  v_body text := regexp_replace(p_body, '^\s+|\s+$', '', 'g');
begin
  select * into v_msg from public.comms_messages where id = p_id;
  if not found or v_msg.deleted_at is not null or not public.can_read_channel(v_msg.channel_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if v_msg.author_id is distinct from auth.uid() then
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
revoke execute on function public.edit_message(bigint, text) from public, anon;
grant execute on function public.edit_message(bigint, text) to authenticated;

-- Authors remove their own messages; leaders can remove anyone's in a
-- channel they can read (logged).
create function public.delete_message(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_msg public.comms_messages;
begin
  select * into v_msg from public.comms_messages where id = p_id;
  if not found or v_msg.deleted_at is not null or not public.can_read_channel(v_msg.channel_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if v_msg.author_id is distinct from auth.uid() then
    if not public.is_leader() then
      raise exception 'You can only remove your own messages' using errcode = '42501';
    end if;
    perform public.audit('comms.remove', v_msg.author_id::text, jsonb_build_object(
      'channel_id', v_msg.channel_id, 'message_id', v_msg.id, 'body', left(v_msg.body, 500)));
  end if;
  update public.comms_messages set deleted_at = now(), body = '', pinned = false where id = p_id;
end;
$$;
revoke execute on function public.delete_message(bigint) from public, anon;
grant execute on function public.delete_message(bigint) to authenticated;

-- Leaders pin messages to the top of a channel they can read.
create function public.pin_message(p_id bigint, p_pinned boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_msg public.comms_messages;
begin
  select * into v_msg from public.comms_messages where id = p_id;
  if not found or v_msg.deleted_at is not null or not public.can_read_channel(v_msg.channel_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if not public.is_leader() then
    raise exception 'Only leaders can pin messages' using errcode = '42501';
  end if;
  update public.comms_messages set pinned = p_pinned where id = p_id;
end;
$$;
revoke execute on function public.pin_message(bigint, boolean) from public, anon;
grant execute on function public.pin_message(bigint, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Channels open and close with squads and ops
-- ---------------------------------------------------------------------------
create function public.comms_unit_channel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind in ('squad', 'hq') then
    insert into public.comms_channels (kind, unit_id) values ('squad', new.id) on conflict (unit_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger comms_unit_channel after insert on public.units
  for each row execute function public.comms_unit_channel();

create function public.comms_op_channel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' then
    insert into public.comms_channels (kind, op_id) values ('op', new.id)
    on conflict (op_id) do update set archived_at = null;
  elsif new.status in ('completed', 'cancelled') then
    update public.comms_channels set archived_at = coalesce(archived_at, now()) where op_id = new.id;
  end if;
  return new;
end;
$$;
create trigger comms_op_channel after insert or update of status on public.operations
  for each row execute function public.comms_op_channel();

insert into public.comms_channels (kind) values ('leaders');
insert into public.comms_channels (kind, unit_id) select 'squad', id from public.units where kind in ('squad', 'hq');
insert into public.comms_channels (kind, op_id) select 'op', id from public.operations where status = 'published';
