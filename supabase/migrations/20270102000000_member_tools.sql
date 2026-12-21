-- Member tools: op notifications, the reserve list as a waitlist, slot
-- swaps, a personal calendar feed, squad notes and availability, and kit
-- lists per role.

-- ---------------------------------------------------------------------------
-- Notification kinds
-- ---------------------------------------------------------------------------
alter table public.member_notices drop constraint member_notices_kind_check;
alter table public.member_notices add constraint member_notices_kind_check check (kind in (
  'joined', 'rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff',
  'request', 'request_reply', 'commendation', 'mentor', 'mentee',
  'op_published', 'op_changed', 'op_cancelled', 'op_slot', 'op_signup_closing',
  'swap_request', 'swap_answer', 'squad_note'));

-- Queues the same notice for many members at once.
create function public.queue_notices(p_members uuid[], p_kind text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.member_notices (member_id, kind, detail)
  select distinct m, p_kind, p_detail from unnest(p_members) m where m is not null;
$$;
revoke execute on function public.queue_notices(uuid[], text, jsonb) from public, anon, authenticated;

-- Everyone with a stake in an op: slotted members and those who answered.
create function public.op_people(p_op_id bigint, p_reserve_only boolean default false)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct m), '{}') from (
    select member_id m from public.op_slots where op_id = p_op_id and member_id is not null
    union
    select member_id from public.op_responses
     where op_id = p_op_id and (not p_reserve_only or response = 'reserve')
  ) x
$$;
revoke execute on function public.op_people(bigint, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Operations: published, changed, cancelled
-- ---------------------------------------------------------------------------
create function public.notice_op_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_detail jsonb := jsonb_build_object('op_id', new.id, 'op', new.name, 'starts_at', new.starts_at, 'kind', new.kind);
  v_people uuid[];
begin
  if old.status = 'draft' and new.status = 'published' then
    -- Everyone active hears about a new op; training only reaches those
    -- who don't hold the qualification it teaches.
    perform public.queue_notices(array(
      select p.id from public.profiles p
       where p.tier <> 'guest' and p.status = 'active' and p.id is distinct from auth.uid()
         and (new.qualification_id is null or not exists (
               select 1 from public.member_quals mq
                where mq.member_id = p.id and mq.qualification_id = new.qualification_id and mq.status = 'approved'))),
      'op_published', v_detail || jsonb_build_object('map', new.map, 'game_mode', new.game_mode));
    return new;
  end if;

  if new.status <> 'published' and not (old.status = 'published' and new.status = 'cancelled') then
    return new;
  end if;
  v_people := array(select unnest(public.op_people(new.id)) except select auth.uid());

  if old.status = 'published' and new.status = 'cancelled' then
    perform public.queue_notices(v_people, 'op_cancelled', v_detail);
  elsif old.status = 'published'
        and (abs(extract(epoch from new.starts_at - old.starts_at)) >= 60
             or new.map is distinct from old.map or new.game_mode is distinct from old.game_mode) then
    perform public.queue_notices(v_people, 'op_changed', v_detail || jsonb_build_object(
      'old_starts_at', old.starts_at,
      'time', abs(extract(epoch from new.starts_at - old.starts_at)) >= 60,
      'map', new.map, 'old_map', old.map, 'game_mode', new.game_mode));
  end if;
  return new;
end;
$$;

create trigger notice_op_change
  after update of status, starts_at, map, game_mode on public.operations
  for each row execute function public.notice_op_change();

-- ---------------------------------------------------------------------------
-- Op slots: placed by someone else, and the reserve list as a waitlist
-- ---------------------------------------------------------------------------
alter table public.op_responses add column responded_at timestamptz not null default now();

-- How a slot changed hands inside this transaction ('swap', 'waitlist'),
-- so the notice can say so or stay quiet.
create function public.slot_change_via() returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('ravenfall.via', true), ''), 'direct')
$$;

create function public.notice_op_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_via text := public.slot_change_via();
begin
  if new.member_id is null or new.member_id is not distinct from old.member_id
     or new.member_id is not distinct from auth.uid() or v_via = 'swap' then
    return new;
  end if;
  perform public.queue_notice(new.member_id, 'op_slot', (
    select jsonb_build_object('op_id', o.id, 'op', o.name, 'starts_at', o.starts_at,
             'unit', new.unit_label, 'role', r.code, 'role_name', coalesce(new.title, r.name),
             'waitlist', v_via = 'waitlist')
      from public.operations o, public.roles r
     where o.id = new.op_id and r.id = new.role_id));
  return new;
end;
$$;

create trigger notice_op_slot
  after insert or update of member_id on public.op_slots
  for each row execute function public.notice_op_slot();

-- When someone leaves a slot of an upcoming published op, the first member
-- on the reserve list who is qualified for it takes it.
create function public.fill_from_reserve() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_op   public.operations;
  v_next uuid;
begin
  if old.member_id is null or new.member_id is not null or public.slot_change_via() = 'swap' then
    return new;
  end if;
  select * into v_op from public.operations where id = new.op_id;
  if v_op.status <> 'published' or v_op.starts_at <= now() then
    return new;
  end if;
  select r.member_id into v_next
    from public.op_responses r
    join public.profiles p on p.id = r.member_id
   where r.op_id = new.op_id and r.response = 'reserve'
     and r.member_id <> old.member_id
     and p.tier <> 'guest' and p.status <> 'discharged'
     and not exists (select 1 from public.op_slots s where s.op_id = new.op_id and s.member_id = r.member_id)
     and cardinality(public.missing_quals_for_op_slot(new.id, r.member_id)) = 0
   order by r.responded_at, r.member_id
   limit 1;
  if v_next is null then
    return new;
  end if;
  perform set_config('ravenfall.via', 'waitlist', true);
  update public.op_slots set member_id = v_next, qual_override = false where id = new.id;
  perform set_config('ravenfall.via', '', true);
  delete from public.op_responses where op_id = new.op_id and member_id = v_next;
  return new;
end;
$$;

create trigger fill_from_reserve
  after update of member_id on public.op_slots
  for each row execute function public.fill_from_reserve();

-- Reserve keeps its place in line: answering reserve again doesn't reset it.
create or replace function public.respond_to_op(p_op_id bigint, p_response public.op_response)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_op  public.operations;
begin
  if v_uid is null or not public.is_member() then
    raise exception 'Only members can respond' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id;
  if not found or v_op.status <> 'published' then
    raise exception 'This operation is not open for sign-up' using errcode = 'P0001';
  end if;
  if now() >= coalesce(v_op.signup_cutoff, v_op.starts_at) then
    raise exception 'Sign-up for this operation has closed; ask a leader' using errcode = 'P0001';
  end if;

  update public.op_slots set member_id = null, qual_override = false
   where op_id = p_op_id and member_id = v_uid;
  if p_response is null then
    delete from public.op_responses where op_id = p_op_id and member_id = v_uid;
  else
    insert into public.op_responses (op_id, member_id, response) values (p_op_id, v_uid, p_response)
    on conflict (op_id, member_id) do update
      set response = excluded.response,
          responded_at = case when public.op_responses.response = excluded.response
                              then public.op_responses.responded_at else now() end;
  end if;
end;
$$;

-- Where the caller stands on the reserve list of an op (1 = next in), or null.
create function public.reserve_position(p_op_id bigint)
returns integer language sql stable security definer set search_path = '' as $$
  select pos::int from (
    select member_id, row_number() over (order by responded_at, member_id) pos
      from public.op_responses where op_id = p_op_id and response = 'reserve') x
   where member_id = auth.uid()
$$;
revoke execute on function public.reserve_position(bigint) from public, anon;
grant execute on function public.reserve_position(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Slot swaps between two slotted members of the same op
-- ---------------------------------------------------------------------------
create table public.op_swaps (
  id          bigint generated always as identity primary key,
  op_id       bigint not null references public.operations on delete cascade,
  from_id     uuid not null references public.profiles on delete cascade default auth.uid(),
  to_id       uuid not null references public.profiles on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  check (from_id <> to_id)
);
create unique index op_swaps_one_pending on public.op_swaps (op_id, from_id) where status = 'pending';
create index op_swaps_to on public.op_swaps (to_id, status);
alter table public.op_swaps enable row level security;
revoke all on public.op_swaps from anon, authenticated;
grant select on public.op_swaps to authenticated;
create policy "op_swaps: own or leaders" on public.op_swaps for select to authenticated
  using (from_id = auth.uid() or to_id = auth.uid() or public.is_leader());

create function public.request_swap(p_op_id bigint, p_with uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_op   public.operations;
  v_mine public.op_slots;
  v_them public.op_slots;
  v_id   bigint;
begin
  if not public.is_member() then
    raise exception 'Only members can swap slots' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id;
  if not found or v_op.status <> 'published' or now() >= coalesce(v_op.signup_cutoff, v_op.starts_at) then
    raise exception 'Sign-up for this operation has closed' using errcode = 'P0001';
  end if;
  select * into v_mine from public.op_slots where op_id = p_op_id and member_id = auth.uid();
  select * into v_them from public.op_slots where op_id = p_op_id and member_id = p_with;
  if v_mine.id is null or v_them.id is null then
    raise exception 'You both need a slot in this op to swap' using errcode = 'P0001';
  end if;
  if cardinality(public.missing_quals_for_op_slot(v_them.id, auth.uid())) > 0 then
    raise exception 'You are not qualified for their slot' using errcode = 'P0001';
  end if;
  if cardinality(public.missing_quals_for_op_slot(v_mine.id, p_with)) > 0 then
    raise exception 'They are not qualified for your slot' using errcode = 'P0001';
  end if;
  update public.op_swaps set status = 'cancelled', answered_at = now()
   where op_id = p_op_id and from_id = auth.uid() and status = 'pending';
  insert into public.op_swaps (op_id, from_id, to_id) values (p_op_id, auth.uid(), p_with) returning id into v_id;
  perform public.queue_notice(p_with, 'swap_request', jsonb_build_object(
    'op_id', p_op_id, 'op', v_op.name, 'swap_id', v_id,
    'from', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid()),
    'their_role', (select r.name from public.roles r where r.id = v_mine.role_id),
    'their_unit', v_mine.unit_label));
  return v_id;
end;
$$;

create function public.answer_swap(p_swap_id bigint, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_swap public.op_swaps;
  v_op   public.operations;
  v_a    public.op_slots;  -- the asker's slot
  v_b    public.op_slots;  -- the answerer's slot
begin
  select * into v_swap from public.op_swaps where id = p_swap_id for update;
  if not found or v_swap.status <> 'pending' then
    raise exception 'This swap request is no longer open' using errcode = 'P0001';
  end if;
  if v_swap.to_id is distinct from auth.uid() and not (v_swap.from_id = auth.uid() and not p_accept) then
    raise exception 'Only the member asked can answer' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = v_swap.op_id;

  if not p_accept then
    update public.op_swaps set status = case when v_swap.from_id = auth.uid() then 'cancelled' else 'declined' end,
           answered_at = now() where id = p_swap_id;
    if v_swap.to_id = auth.uid() then
      perform public.queue_notice(v_swap.from_id, 'swap_answer', jsonb_build_object(
        'op_id', v_op.id, 'op', v_op.name, 'accepted', false,
        'name', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid())));
    end if;
    return;
  end if;

  if v_op.status <> 'published' or now() >= coalesce(v_op.signup_cutoff, v_op.starts_at) then
    raise exception 'Sign-up for this operation has closed' using errcode = 'P0001';
  end if;
  select * into v_a from public.op_slots where op_id = v_op.id and member_id = v_swap.from_id for update;
  select * into v_b from public.op_slots where op_id = v_op.id and member_id = v_swap.to_id for update;
  if v_a.id is null or v_b.id is null then
    update public.op_swaps set status = 'cancelled', answered_at = now() where id = p_swap_id;
    raise exception 'One of you has left the op since this was asked' using errcode = 'P0001';
  end if;
  if cardinality(public.missing_quals_for_op_slot(v_b.id, v_swap.from_id)) > 0
     or cardinality(public.missing_quals_for_op_slot(v_a.id, v_swap.to_id)) > 0 then
    raise exception 'One of you is not qualified for the other slot' using errcode = 'P0001';
  end if;

  perform set_config('ravenfall.via', 'swap', true);
  update public.op_slots set member_id = null where id in (v_a.id, v_b.id);
  update public.op_slots set member_id = v_swap.to_id, qual_override = false where id = v_a.id;
  update public.op_slots set member_id = v_swap.from_id, qual_override = false where id = v_b.id;
  perform set_config('ravenfall.via', '', true);

  update public.op_swaps set status = 'accepted', answered_at = now() where id = p_swap_id;
  update public.op_swaps set status = 'cancelled', answered_at = now()
   where op_id = v_op.id and status = 'pending' and id <> p_swap_id
     and (from_id in (v_swap.from_id, v_swap.to_id) or to_id in (v_swap.from_id, v_swap.to_id));
  perform public.queue_notice(v_swap.from_id, 'swap_answer', jsonb_build_object(
    'op_id', v_op.id, 'op', v_op.name, 'accepted', true,
    'name', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid()),
    'role_name', (select r.name from public.roles r where r.id = v_b.role_id), 'unit', v_b.unit_label));
end;
$$;

revoke execute on function public.request_swap(bigint, uuid) from public, anon;
revoke execute on function public.answer_swap(bigint, boolean) from public, anon;
grant execute on function public.request_swap(bigint, uuid) to authenticated;
grant execute on function public.answer_swap(bigint, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Sign-up closing reminders (scheduled job)
-- ---------------------------------------------------------------------------
-- Ops whose sign-up closes within 24 hours, with slots open: every active
-- member who hasn't signed up or answered gets one reminder per op.
create function public.queue_signup_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_op    record;
  v_count integer := 0;
  v_ids   uuid[];
begin
  for v_op in
    select o.id, o.name, o.starts_at, coalesce(o.signup_cutoff, o.starts_at) closes
      from public.operations o
     where o.status = 'published'
       and coalesce(o.signup_cutoff, o.starts_at) > now()
       and coalesce(o.signup_cutoff, o.starts_at) <= now() + interval '24 hours'
       and exists (select 1 from public.op_slots s where s.op_id = o.id and s.member_id is null)
  loop
    insert into public.notification_log (kind, key) values ('site_signup_closing', v_op.id::text)
    on conflict do nothing;
    if not found then
      continue;
    end if;
    v_ids := array(
      select p.id from public.profiles p
       where p.tier <> 'guest' and p.status = 'active'
         and not (p.id = any (public.op_people(v_op.id))));
    perform public.queue_notices(v_ids, 'op_signup_closing', jsonb_build_object(
      'op_id', v_op.id, 'op', v_op.name, 'starts_at', v_op.starts_at, 'closes', v_op.closes));
    v_count := v_count + cardinality(v_ids);
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.queue_signup_reminders() from public, anon, authenticated;
grant execute on function public.queue_signup_reminders() to service_role;

-- ---------------------------------------------------------------------------
-- Personal calendar feed
-- ---------------------------------------------------------------------------
-- A secret link per member. Calendar apps fetch it without signing in, so
-- the token is the only key: members can replace it if it leaks.
create table public.calendar_feeds (
  member_id  uuid primary key references public.profiles on delete cascade,
  token      uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;

create function public.my_calendar_token(p_reset boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_token uuid;
begin
  if not public.is_member() then
    raise exception 'Only members have a calendar feed' using errcode = '42501';
  end if;
  if p_reset then
    delete from public.calendar_feeds where member_id = auth.uid();
  end if;
  insert into public.calendar_feeds (member_id) values (auth.uid()) on conflict (member_id) do nothing;
  select token into v_token from public.calendar_feeds where member_id = auth.uid();
  return v_token;
end;
$$;
revoke execute on function public.my_calendar_token(boolean) from public, anon;
grant execute on function public.my_calendar_token(boolean) to authenticated;

-- Published, completed and cancelled ops from the last 30 days on, with the
-- member's own slot or answer. Cancelled ops stay so calendars drop them.
create function public.calendar_feed(p_token uuid)
returns table (id bigint, name text, starts_at timestamptz, duration_min smallint, map text, game_mode text,
               status public.op_status, kind text, updated_at timestamptz, my_slot text, my_response text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, o.starts_at, o.duration_min, o.map, o.game_mode, o.status, o.kind::text, o.updated_at,
         (select s.unit_label || ' · ' || coalesce(s.title, r.name)
            from public.op_slots s join public.roles r on r.id = s.role_id
           where s.op_id = o.id and s.member_id = f.member_id),
         (select resp.response::text from public.op_responses resp where resp.op_id = o.id and resp.member_id = f.member_id)
    from public.calendar_feeds f
    join public.profiles p on p.id = f.member_id and p.tier <> 'guest' and p.status <> 'discharged'
    join public.operations o on o.status in ('published', 'completed', 'cancelled')
   where f.token = p_token
     and o.starts_at > now() - interval '30 days'
   order by o.starts_at
$$;
revoke execute on function public.calendar_feed(uuid) from public;
grant execute on function public.calendar_feed(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Squads: notes from the squad's leaders, and when the squad can play
-- ---------------------------------------------------------------------------
create table public.squad_notes (
  id         bigint generated always as identity primary key,
  unit_id    smallint not null references public.units on delete cascade,
  author_id  uuid references public.profiles on delete set null default auth.uid(),
  body       text not null check (char_length(body) between 2 and 1000),
  created_at timestamptz not null default now()
);
create index squad_notes_unit on public.squad_notes (unit_id, created_at desc);
alter table public.squad_notes enable row level security;
revoke all on public.squad_notes from anon, authenticated;
grant select on public.squad_notes to authenticated;
create policy "squad_notes: members read" on public.squad_notes for select to authenticated using (public.is_member());

-- Everyone slotted in a unit or the units under it.
create function public.unit_members(p_unit_id smallint)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with recursive tree as (
    select id from public.units where id = p_unit_id
    union all
    select u.id from public.units u join tree t on u.parent_id = t.id)
  select s.member_id from public.slots s join tree t on t.id = s.unit_id where s.member_id is not null
$$;
revoke execute on function public.unit_members(smallint) from public, anon, authenticated;

create function public.post_squad_note(p_unit_id smallint, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_id   bigint;
  v_unit public.units;
begin
  if not public.can_manage_unit(p_unit_id) then
    raise exception 'Only this squad''s leaders can post notes' using errcode = '42501';
  end if;
  select * into v_unit from public.units where id = p_unit_id;
  insert into public.squad_notes (unit_id, body) values (p_unit_id, trim(p_body)) returning id into v_id;
  perform public.queue_notices(array(select public.unit_members(p_unit_id) except select auth.uid()),
    'squad_note', jsonb_build_object('unit_id', p_unit_id, 'squad', coalesce(v_unit.callsign, v_unit.name),
      'from', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid()),
      'body', left(trim(p_body), 140)));
  return v_id;
end;
$$;

create function public.delete_squad_note(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_note public.squad_notes;
begin
  select * into v_note from public.squad_notes where id = p_id;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if not public.can_manage_unit(v_note.unit_id) then
    raise exception 'Only this squad''s leaders can remove notes' using errcode = '42501';
  end if;
  delete from public.squad_notes where id = p_id;
end;
$$;

-- How many of a squad's members are free in each UTC hour of the week
-- (counts only, never who).
create function public.squad_availability(p_unit_id smallint)
returns table (hour smallint, members integer, reporting integer)
language sql stable security definer set search_path = '' as $$
  with squad as (
    select a.hours from public.availability a
     where a.member_id in (select public.unit_members(p_unit_id)) and cardinality(a.hours) > 0)
  select h.hour::smallint,
         (select count(*) from squad where h.hour::smallint = any (squad.hours))::int,
         (select count(*) from squad)::int
    from generate_series(0, 167) h(hour)
   where public.is_member()
   order by h.hour
$$;

revoke execute on function public.post_squad_note(smallint, text) from public, anon;
revoke execute on function public.delete_squad_note(bigint) from public, anon;
revoke execute on function public.squad_availability(smallint) from public, anon;
grant execute on function public.post_squad_note(smallint, text) to authenticated;
grant execute on function public.delete_squad_note(bigint) to authenticated;
grant execute on function public.squad_availability(smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- Kit lists per role (admins edit them in the catalogue)
-- ---------------------------------------------------------------------------
alter table public.roles add column loadout text check (loadout is null or char_length(loadout) <= 1000);

-- ---------------------------------------------------------------------------
-- Briefing: the five paragraphs of an orders brief, each optional
-- ---------------------------------------------------------------------------
alter table public.operations
  add column situation      text check (char_length(situation) <= 2000),
  add column mission        text check (char_length(mission) <= 2000),
  add column execution      text check (char_length(execution) <= 2000),
  add column sustainment    text check (char_length(sustainment) <= 2000),
  add column command_signal text check (char_length(command_signal) <= 2000);

-- Start each role's kit list from its description; admins refine it.
update public.roles set loadout = description where loadout is null and description is not null;
