-- Phase 5: attendance and member stats (DESIGN.md §8, §9).
--
-- Leaders take attendance once an op has started. Stats count completed ops
-- since a member joined: present and late count as attended; excused ops,
-- and ops during a logged leave, are left out; anything else is a miss.

create index attendance_member_idx on public.attendance (member_id);

-- Record (or with p_state null, clear) one member's attendance for an op.
create function public.record_attendance(p_op_id bigint, p_member_id uuid, p_state public.attendance_state)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_op     public.operations;
  v_member public.profiles;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can take attendance' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id;
  if not found then
    raise exception 'Operation not found' using errcode = 'P0002';
  end if;
  if v_op.status not in ('published', 'completed') then
    raise exception 'Attendance is only taken for published operations' using errcode = 'P0001';
  end if;
  if v_op.starts_at > now() then
    raise exception 'This operation has not started yet' using errcode = 'P0001';
  end if;

  if p_state is null then
    delete from public.attendance where op_id = p_op_id and member_id = p_member_id;
    return;
  end if;

  select * into v_member from public.profiles where id = p_member_id;
  if not found or v_member.tier = 'guest' then
    raise exception 'Only members have attendance' using errcode = 'P0001';
  end if;

  insert into public.attendance (op_id, member_id, state, recorded_by, recorded_at)
  values (p_op_id, p_member_id, p_state, auth.uid(), now())
  on conflict (op_id, member_id) do update
    set state = excluded.state, recorded_by = excluded.recorded_by, recorded_at = excluded.recorded_at;
end;
$$;

-- Mark everyone slotted for the op, who has no record yet, as present.
create function public.mark_remaining_present(p_op_id bigint)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid;
  v_count  integer := 0;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can take attendance' using errcode = '42501';
  end if;
  for v_member in
    select s.member_id from public.op_slots s
     where s.op_id = p_op_id and s.member_id is not null
       and not exists (select 1 from public.attendance a where a.op_id = p_op_id and a.member_id = s.member_id)
  loop
    perform public.record_attendance(p_op_id, v_member, 'present');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Close the sheet: everyone slotted must be marked; the op becomes Completed.
create function public.complete_attendance(p_op_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_op       public.operations;
  v_unmarked integer;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can take attendance' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id for update;
  if not found then
    raise exception 'Operation not found' using errcode = 'P0002';
  end if;
  if v_op.status <> 'published' or v_op.starts_at > now() then
    raise exception 'Only a published operation that has started can be completed' using errcode = 'P0001';
  end if;
  select count(*) into v_unmarked from public.op_slots s
   where s.op_id = p_op_id and s.member_id is not null
     and not exists (select 1 from public.attendance a where a.op_id = p_op_id and a.member_id = s.member_id);
  if v_unmarked > 0 then
    raise exception '% slotted member(s) still unmarked', v_unmarked using errcode = 'P0001';
  end if;
  update public.operations set status = 'completed' where id = p_op_id;
  perform public.audit('op.attendance_complete', p_op_id::text,
    (select jsonb_object_agg(state, n) from (
       select state, count(*) n from public.attendance where op_id = p_op_id group by state) x));
end;
$$;

-- ---------------------------------------------------------------------------
-- Per-member stats. With p_member_id null: every current member (leaders
-- only). Otherwise one member (themselves or leaders).
-- ---------------------------------------------------------------------------
create function public.attendance_stats(p_member_id uuid default null)
returns table (
  member_id        uuid,
  attended_30      integer,
  counted_30       integer,
  attended_90      integer,
  counted_90       integer,
  attended_total   integer,
  streak           integer,
  last_attended_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if p_member_id is null and not public.is_leader() then
    raise exception 'Only leaders can see everyone''s attendance' using errcode = '42501';
  end if;
  if p_member_id is not null and p_member_id <> auth.uid() and not public.is_leader() then
    raise exception 'You can only see your own attendance' using errcode = '42501';
  end if;

  return query
  with members as (
    select p.id, coalesce(p.joined_at, p.created_at) as since
      from public.profiles p
     where (p_member_id is null and p.tier <> 'guest' and p.status <> 'discharged')
        or p.id = p_member_id
  ),
  history as (
    select m.id as mid, o.starts_at,
           case
             when a.state is not null then a.state::text
             when exists (select 1 from public.leaves l
                           where l.member_id = m.id
                             and (o.starts_at at time zone 'UTC')::date between l.starts_on and l.ends_on)
               then 'excused'
             else 'missed'
           end as state
      from members m
      join public.operations o on o.status = 'completed' and o.starts_at >= m.since and o.starts_at <= now()
      left join public.attendance a on a.op_id = o.id and a.member_id = m.id
  ),
  counted as (
    select h.*, h.state in ('present', 'late') as attended,
           row_number() over (partition by h.mid order by h.starts_at desc) as rn
      from history h where h.state <> 'excused'
  ),
  streaks as (
    select c.mid, coalesce(min(c.rn) filter (where not c.attended) - 1, count(*)) as streak
      from counted c group by c.mid
  )
  select m.id,
         count(*) filter (where c.attended and c.starts_at > now() - interval '30 days')::int,
         count(c.mid) filter (where c.starts_at > now() - interval '30 days')::int,
         count(*) filter (where c.attended and c.starts_at > now() - interval '90 days')::int,
         count(c.mid) filter (where c.starts_at > now() - interval '90 days')::int,
         count(*) filter (where c.attended)::int,
         coalesce(max(s.streak), 0)::int,
         max(c.starts_at) filter (where c.attended)
    from members m
    left join counted c on c.mid = m.id
    left join streaks s on s.mid = m.id
   group by m.id;
end;
$$;

revoke execute on function public.record_attendance(bigint, uuid, public.attendance_state) from public, anon;
revoke execute on function public.mark_remaining_present(bigint) from public, anon;
revoke execute on function public.complete_attendance(bigint) from public, anon;
revoke execute on function public.attendance_stats(uuid) from public, anon;
grant execute on function public.record_attendance(bigint, uuid, public.attendance_state) to authenticated;
grant execute on function public.mark_remaining_present(bigint) to authenticated;
grant execute on function public.complete_attendance(bigint) to authenticated;
grant execute on function public.attendance_stats(uuid) to authenticated;
