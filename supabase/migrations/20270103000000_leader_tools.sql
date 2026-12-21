-- Leader tools: leadership notices in the inbox, messages and nudges to an
-- op, duplicating and repeating ops, a promotion board, qualification
-- coverage, and reading the change history.

-- ---------------------------------------------------------------------------
-- Notification kinds
-- ---------------------------------------------------------------------------
alter table public.member_notices drop constraint member_notices_kind_check;
alter table public.member_notices add constraint member_notices_kind_check check (kind in (
  'joined', 'rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff',
  'request', 'request_reply', 'commendation', 'mentor', 'mentee',
  'op_published', 'op_changed', 'op_cancelled', 'op_slot', 'op_signup_closing',
  'swap_request', 'swap_answer', 'squad_note',
  'application', 'approval', 'shop_request', 'attendance_due', 'op_message', 'op_nudge'));

-- Active members at or above a tier.
create function public.members_at(p_tier text)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.profiles
   where status = 'active'
     and case p_tier when 'admin' then tier = 'admin' else tier in ('leader', 'admin') end
$$;
revoke execute on function public.members_at(text) from public, anon, authenticated;

-- New applications: every active leader and admin.
create function public.notice_application() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.queue_notices(public.members_at('leader'), 'application', jsonb_build_object(
    'id', new.id,
    'name', (select coalesce(callsign, discord_name) from public.profiles where id = new.applicant_id)));
  return new;
end;
$$;
create trigger notice_application after insert on public.applications
  for each row execute function public.notice_application();

-- Proposals waiting for an admin: one notice per statement, so a training
-- that proposes a qualification for ten trainees sends one, not ten.
create function public.notice_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
  v_member uuid;
  v_kind text := tg_argv[0];
begin
  select count(*), min(member_id::text)::uuid into v_count, v_member from added where status = 'proposed';
  if v_count = 0 then
    return null;
  end if;
  perform public.queue_notices(
    array(select unnest(public.members_at('admin')) except select auth.uid()),
    'approval', jsonb_build_object('kind', v_kind, 'count', v_count,
      'name', case when v_count = 1 then (select coalesce(callsign, discord_name) from public.profiles where id = v_member) end));
  return null;
end;
$$;
create trigger notice_approval after insert on public.member_quals
  referencing new table as added for each statement execute function public.notice_approval('qual');
create trigger notice_approval after insert on public.member_awards
  referencing new table as added for each statement execute function public.notice_approval('award');
create trigger notice_approval after insert on public.promotions
  referencing new table as added for each statement execute function public.notice_approval('promotion');

-- New HQ requests: the shop's staff, or the admins if the shop has none.
create function public.notice_shop_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid[];
begin
  select coalesce(array_agg(sa.member_id), '{}') into v_staff
    from public.staff_assignments sa join public.profiles p on p.id = sa.member_id
   where sa.shop = new.shop and p.status = 'active' and p.tier <> 'guest';
  if cardinality(v_staff) = 0 then
    v_staff := public.members_at('admin');
  end if;
  perform public.queue_notices(array(select unnest(v_staff) except select new.requester_id),
    'shop_request', jsonb_build_object('id', new.id, 'shop', new.shop, 'kind', new.kind,
      'name', (select coalesce(callsign, discord_name) from public.profiles where id = new.requester_id)));
  return new;
end;
$$;
create trigger notice_shop_request after insert on public.requests
  for each row execute function public.notice_shop_request();

-- Ops that ended over an hour ago without an attendance sheet: the leader
-- who made the op (or every leader if they've gone), once per op.
create function public.queue_attendance_due() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_op    record;
  v_count integer := 0;
  v_to    uuid[];
begin
  for v_op in
    select o.* from public.operations o
     where o.status = 'published'
       and o.starts_at + make_interval(mins => o.duration_min) < now() - interval '1 hour'
       and o.starts_at > now() - interval '14 days'
  loop
    insert into public.notification_log (kind, key) values ('site_attendance_due', v_op.id::text)
    on conflict do nothing;
    if not found then
      continue;
    end if;
    select array[p.id] into v_to from public.profiles p
     where p.id = v_op.created_by and p.status = 'active' and p.tier in ('leader', 'admin');
    v_to := coalesce(v_to, public.members_at('leader'));
    perform public.queue_notices(v_to, 'attendance_due', jsonb_build_object(
      'op_id', v_op.id, 'op', v_op.name, 'starts_at', v_op.starts_at));
    v_count := v_count + cardinality(v_to);
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.queue_attendance_due() from public, anon, authenticated;
grant execute on function public.queue_attendance_due() to service_role;

-- ---------------------------------------------------------------------------
-- Messages to an op, and nudging those who haven't answered
-- ---------------------------------------------------------------------------
create table public.op_messages (
  id         bigint generated always as identity primary key,
  op_id      bigint not null references public.operations on delete cascade,
  author_id  uuid references public.profiles on delete set null default auth.uid(),
  body       text not null check (char_length(body) between 2 and 500),
  created_at timestamptz not null default now()
);
create index op_messages_op on public.op_messages (op_id, created_at desc);
alter table public.op_messages enable row level security;
revoke all on public.op_messages from anon, authenticated;
grant select on public.op_messages to authenticated;
create policy "op_messages: members read" on public.op_messages for select to authenticated using (public.is_member());

create function public.post_op_message(p_op_id bigint, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_op public.operations;
  v_id bigint;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can message an op' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id;
  if not found or v_op.status <> 'published' then
    raise exception 'Only published ops can be messaged' using errcode = 'P0001';
  end if;
  insert into public.op_messages (op_id, body) values (p_op_id, trim(p_body)) returning id into v_id;
  perform public.queue_notices(array(select unnest(public.op_people(p_op_id)) except select auth.uid()),
    'op_message', jsonb_build_object('op_id', p_op_id, 'op', v_op.name,
      'from', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid()),
      'body', left(trim(p_body), 140)));
  return v_id;
end;
$$;

-- Active members who haven't taken a slot or answered, flagged if a logged
-- leave covers the op's day.
create function public.op_silent_members(p_op_id bigint)
returns table (id uuid, callsign text, discord_name text, rank_code text, on_leave boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.callsign, p.discord_name, r.code,
         exists (select 1 from public.leaves l
                  where l.member_id = p.id and (o.starts_at at time zone 'UTC')::date between l.starts_on and l.ends_on)
    from public.operations o
    join public.profiles p on p.tier <> 'guest' and p.status in ('active', 'loa')
    left join public.ranks r on r.id = p.rank_id
   where o.id = p_op_id and public.is_leader()
     and not (p.id = any (public.op_people(p_op_id)))
   order by r.sort_order desc nulls last, coalesce(p.callsign, p.discord_name)
$$;

-- Reminds the silent (not on leave) to answer. At most every 6 hours per op.
create function public.nudge_op(p_op_id bigint)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_op   public.operations;
  v_ids  uuid[];
  v_last timestamptz;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can send reminders' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id;
  if not found or v_op.status <> 'published' or now() >= coalesce(v_op.signup_cutoff, v_op.starts_at) then
    raise exception 'Sign-up for this operation is closed' using errcode = 'P0001';
  end if;
  select sent_at into v_last from public.notification_log where kind = 'op_nudge' and key = p_op_id::text;
  if v_last > now() - interval '6 hours' then
    raise exception 'A reminder went out less than 6 hours ago' using errcode = 'P0001';
  end if;
  insert into public.notification_log (kind, key, sent_at) values ('op_nudge', p_op_id::text, now())
  on conflict (kind, key) do update set sent_at = now();
  v_ids := array(select s.id from public.op_silent_members(p_op_id) s
                  join public.profiles p on p.id = s.id
                 where not s.on_leave and p.status = 'active');
  perform public.queue_notices(v_ids, 'op_nudge', jsonb_build_object(
    'op_id', v_op.id, 'op', v_op.name, 'starts_at', v_op.starts_at,
    'from', (select coalesce(callsign, discord_name) from public.profiles where id = auth.uid())));
  perform public.audit('op.nudge', p_op_id::text, jsonb_build_object('members', cardinality(v_ids)));
  return cardinality(v_ids);
end;
$$;

revoke execute on function public.post_op_message(bigint, text) from public, anon;
revoke execute on function public.op_silent_members(bigint) from public, anon;
revoke execute on function public.nudge_op(bigint) from public, anon;
grant execute on function public.post_op_message(bigint, text) to authenticated;
grant execute on function public.op_silent_members(bigint) to authenticated;
grant execute on function public.nudge_op(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Duplicating an op, once or weekly
-- ---------------------------------------------------------------------------
-- Copies an op's details, briefing, cover and slots (without the people) as
-- drafts. The first copy starts at p_first (default: a week after the
-- original), the rest a week apart.
create function public.duplicate_operation(p_op_id bigint, p_weeks integer default 1, p_first timestamptz default null)
returns bigint[] language plpgsql security definer set search_path = '' as $$
declare
  v_src   public.operations;
  v_start timestamptz;
  v_new   bigint;
  v_slot  public.op_slots;
  v_sid   bigint;
  v_ids   bigint[] := '{}';
begin
  if not public.is_leader() then
    raise exception 'Only leaders can create operations' using errcode = '42501';
  end if;
  if p_weeks is null or p_weeks < 1 or p_weeks > 12 then
    raise exception 'Repeat for 1 to 12 weeks' using errcode = 'P0001';
  end if;
  select * into v_src from public.operations where id = p_op_id;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  for i in 0 .. p_weeks - 1 loop
    v_start := coalesce(p_first, v_src.starts_at + interval '7 days') + make_interval(days => 7 * i);
    insert into public.operations (name, starts_at, duration_min, map, game_mode, signup_cutoff, created_by,
                                   notes, kind, qualification_id, cover_image,
                                   situation, mission, execution, sustainment, command_signal)
    values (v_src.name, v_start, v_src.duration_min, v_src.map, v_src.game_mode,
            v_start - (v_src.starts_at - coalesce(v_src.signup_cutoff, v_src.starts_at)), auth.uid(),
            v_src.notes, v_src.kind, v_src.qualification_id, v_src.cover_image,
            v_src.situation, v_src.mission, v_src.execution, v_src.sustainment, v_src.command_signal)
    returning id into v_new;
    for v_slot in select * from public.op_slots where op_id = p_op_id order by sort_order, id loop
      insert into public.op_slots (op_id, unit_label, role_id, title, sort_order)
      values (v_new, v_slot.unit_label, v_slot.role_id, v_slot.title, v_slot.sort_order)
      returning id into v_sid;
      insert into public.op_slot_requirements (op_slot_id, qualification_id)
      select v_sid, qualification_id from public.op_slot_requirements where op_slot_id = v_slot.id;
    end loop;
    v_ids := v_ids || v_new;
  end loop;
  perform public.audit('op.duplicate', p_op_id::text, jsonb_build_object('copies', v_ids));
  return v_ids;
end;
$$;
revoke execute on function public.duplicate_operation(bigint, integer, timestamptz) from public, anon;
grant execute on function public.duplicate_operation(bigint, integer, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- Promotion board and qualification coverage (leaders)
-- ---------------------------------------------------------------------------
-- Every member below the top rank, with what they still need for the next
-- one, how long they've held their rank and how many ops they've attended.
create function public.promotion_candidates()
returns table (member_id uuid, callsign text, discord_name text, status text,
               rank_code text, next_rank_id smallint, next_rank_code text, next_rank_name text,
               missing text[], days_in_rank integer, ops_total integer, ops_in_rank integer, pending boolean)
language sql stable security definer set search_path = '' as $$
  with m as (
    select p.*, r.code rank_code, r.sort_order rank_order,
           coalesce((select max(coalesce(pr.effective_on::timestamptz, pr.created_at)) from public.promotions pr
                      where pr.member_id = p.id and pr.status = 'approved'), p.joined_at, p.created_at) since
      from public.profiles p left join public.ranks r on r.id = p.rank_id
     where p.tier <> 'guest' and p.status in ('active', 'loa') and public.is_leader()
  )
  select m.id, m.callsign, m.discord_name, m.status::text, m.rank_code, n.id, n.code, n.name,
         public.missing_quals_for_rank(m.id, n.id),
         greatest(0, extract(day from now() - m.since))::int,
         (select count(*) from public.attendance a where a.member_id = m.id and a.state in ('present', 'late'))::int,
         (select count(*) from public.attendance a join public.operations o on o.id = a.op_id
           where a.member_id = m.id and a.state in ('present', 'late') and o.starts_at >= m.since)::int,
         exists (select 1 from public.promotions pr where pr.member_id = m.id and pr.status = 'proposed')
    from m
    cross join lateral (select r.id, r.code, r.name from public.ranks r
                         where r.sort_order > coalesce(m.rank_order, -1) order by r.sort_order limit 1) n
$$;

-- Per qualification: active members who hold it, standing ORBAT slots that
-- need it, filled slots whose holder lacks it, and courses scheduled.
create function public.qual_coverage()
returns table (id smallint, code text, name text, holders integer, slots_needing integer,
               holders_lacking integer, courses integer)
language sql stable security definer set search_path = '' as $$
  with req as (
    select s.id slot_id, s.member_id, coalesce(sr.qualification_id, rr.qualification_id) qid
      from public.slots s
      left join public.slot_requirements sr on sr.slot_id = s.id
      left join public.role_requirements rr
        on rr.role_id = s.role_id and not exists (select 1 from public.slot_requirements x where x.slot_id = s.id)
  )
  select q.id, q.code, q.name,
         (select count(*) from public.member_quals mq join public.profiles p on p.id = mq.member_id
           where mq.qualification_id = q.id and mq.status = 'approved' and p.tier <> 'guest' and p.status in ('active', 'loa'))::int,
         (select count(distinct slot_id) from req where req.qid = q.id)::int,
         (select count(distinct slot_id) from req where req.qid = q.id and req.member_id is not null
             and not exists (select 1 from public.member_quals mq where mq.member_id = req.member_id
                              and mq.qualification_id = q.id and mq.status = 'approved'))::int,
         (select count(*) from public.operations o where o.kind = 'training' and o.qualification_id = q.id
             and o.status = 'published' and o.starts_at > now())::int
    from public.qualifications q
   where public.is_leader()
   order by q.code
$$;

revoke execute on function public.promotion_candidates() from public, anon;
revoke execute on function public.qual_coverage() from public, anon;
grant execute on function public.promotion_candidates() to authenticated;
grant execute on function public.qual_coverage() to authenticated;

-- ---------------------------------------------------------------------------
-- Change history: record leader actions that weren't logged yet
-- ---------------------------------------------------------------------------
create index audit_log_recent on public.audit_log (created_at desc);

-- Every rank change, however it was made (promotion sign-off or a direct edit).
create function public.audit_rank_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.rank_id is distinct from old.rank_id and old.rank_id is not null then
    perform public.audit('rank.change', new.id::text, jsonb_build_object(
      'from', (select code from public.ranks where id = old.rank_id),
      'to', (select code from public.ranks where id = new.rank_id)));
  end if;
  return new;
end;
$$;
create trigger audit_rank_change after update of rank_id on public.profiles
  for each row execute function public.audit_rank_change();

-- Op slots filled by a leader past the qualification lock.
create function public.audit_slot_override() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.qual_override and new.member_id is not null and new.member_id is distinct from old.member_id then
    perform public.audit('op.slot_override', new.member_id::text, jsonb_build_object(
      'op', new.op_id, 'slot', new.unit_label || ' ' || (select code from public.roles where id = new.role_id)));
  end if;
  return new;
end;
$$;
create trigger audit_slot_override after update of member_id, qual_override on public.op_slots
  for each row execute function public.audit_slot_override();
