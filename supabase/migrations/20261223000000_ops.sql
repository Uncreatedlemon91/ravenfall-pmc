-- Phase 4: operations, OPORDs and qualification-gated slot sign-up (DESIGN.md §9).
-- Claiming and leaving slots (claim_op_slot, leave_op_slot) are in the init
-- migration; this adds what leaders need to run an op.

-- Members only see the slots of ops they can see (not drafts).
drop policy "op_slots: members read" on public.op_slots;
create policy "op_slots: members read" on public.op_slots
  for select using (
    public.is_leader() or (public.is_member() and exists (
      select 1 from public.operations o where o.id = op_id and o.status <> 'draft')));

drop policy "op_slot_requirements: members read" on public.op_slot_requirements;
create policy "op_slot_requirements: members read" on public.op_slot_requirements
  for select using (
    public.is_leader() or exists (select 1 from public.op_slots s where s.id = op_slot_id));

create index op_slots_op_idx on public.op_slots (op_id, sort_order);
create index operations_starts_idx on public.operations (starts_at);

-- ---------------------------------------------------------------------------
-- Create an op as a draft, with a copy of the standing ORBAT as its slots.
-- Squads are labelled by name, teams under them as "1-1 / Alpha".
-- ---------------------------------------------------------------------------
create function public.create_operation(
  p_name text,
  p_starts_at timestamptz,
  p_duration_min smallint default 120,
  p_map text default null,
  p_game_mode text default null,
  p_cutoff_min integer default 60)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can create operations' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) < 3 then
    raise exception 'Give the operation a name' using errcode = 'P0001';
  end if;

  insert into public.operations (name, starts_at, duration_min, map, game_mode, signup_cutoff, created_by)
  values (trim(p_name), p_starts_at, coalesce(p_duration_min, 120), nullif(trim(p_map), ''),
          nullif(trim(p_game_mode), ''),
          p_starts_at - make_interval(mins => greatest(coalesce(p_cutoff_min, 0), 0)), auth.uid())
  returning id into v_id;

  insert into public.op_slots (op_id, unit_label, role_id, title, sort_order)
  with recursive tree as (
    select u.id, u.name, u.callsign, u.kind, null::text as parent_label, null::public.unit_kind as parent_kind,
           array[u.sort_order::int, u.id::int] as path
      from public.units u where u.parent_id is null
    union all
    select c.id, c.name, c.callsign, c.kind, coalesce(t.callsign, t.name), t.kind,
           t.path || array[c.sort_order::int, c.id::int]
      from public.units c join tree t on c.parent_id = t.id
     where cardinality(t.path) < 20
  )
  select v_id,
         case when t.parent_kind in ('squad', 'element')
              then t.parent_label || ' / ' || t.name
              else t.name end,
         s.role_id, s.title,
         (row_number() over (order by t.path, s.sort_order, s.id))::smallint
    from tree t join public.slots s on s.unit_id = t.id;

  perform public.audit('op.create', v_id::text, jsonb_build_object('name', p_name));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leaders put anyone in an op slot (or empty it). If the member lacks the
-- slot's quals the placement is marked as an override and logged.
-- ---------------------------------------------------------------------------
create function public.assign_op_slot(p_op_slot_id bigint, p_member_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_slot    public.op_slots;
  v_status  public.op_status;
  v_member  public.profiles;
  v_missing text[] := '{}';
begin
  if not public.is_leader() then
    raise exception 'Only leaders can assign op slots' using errcode = '42501';
  end if;
  select * into v_slot from public.op_slots where id = p_op_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;
  select status into v_status from public.operations where id = v_slot.op_id;
  if v_status = 'cancelled' then
    raise exception 'This operation was cancelled' using errcode = 'P0001';
  end if;

  if p_member_id is not null then
    select * into v_member from public.profiles where id = p_member_id;
    if not found or v_member.tier = 'guest' or v_member.status = 'discharged' then
      raise exception 'Only current members can be slotted' using errcode = 'P0001';
    end if;
    v_missing := public.missing_quals_for_op_slot(p_op_slot_id, p_member_id);
    update public.op_slots set member_id = null, qual_override = false
     where op_id = v_slot.op_id and member_id = p_member_id and id <> p_op_slot_id;
    delete from public.op_responses where op_id = v_slot.op_id and member_id = p_member_id;
  end if;

  update public.op_slots
     set member_id = p_member_id, qual_override = cardinality(v_missing) > 0
   where id = p_op_slot_id;

  perform public.audit(
    case when cardinality(v_missing) > 0 then 'op_slot.override' else 'op_slot.assign' end,
    p_op_slot_id::text,
    jsonb_build_object('op_id', v_slot.op_id, 'member_id', p_member_id,
                       'previous', v_slot.member_id, 'missing', v_missing));
  return cardinality(v_missing) > 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- A member not in a slot marks themselves as reserve or absent (null clears).
-- Responding takes them out of any slot they held.
-- ---------------------------------------------------------------------------
create function public.respond_to_op(p_op_id bigint, p_response public.op_response)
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
    on conflict (op_id, member_id) do update set response = excluded.response;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- For each slot of an op: the quals it needs, and which the viewer lacks.
-- ---------------------------------------------------------------------------
create function public.op_slot_locks(p_op_id bigint)
returns table (op_slot_id bigint, required text[], missing text[])
language sql stable security definer set search_path = '' as $$
  select s.id,
         coalesce((select array_agg(q.code order by q.code)
                     from public.op_slot_required_quals(s.id) r(qid)
                     join public.qualifications q on q.id = r.qid), '{}'),
         public.missing_quals_for_op_slot(s.id, auth.uid())
    from public.op_slots s
    join public.operations o on o.id = s.op_id
   where s.op_id = p_op_id
     and (public.is_leader() or (public.is_member() and o.status <> 'draft'))
$$;

-- ---------------------------------------------------------------------------
-- Move an op through Draft → Published → Completed, or Cancel it.
-- ---------------------------------------------------------------------------
create function public.set_op_status(p_op_id bigint, p_status public.op_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.op_status;
begin
  if not public.is_leader() then
    raise exception 'Only leaders can change an operation' using errcode = '42501';
  end if;
  select status into v_old from public.operations where id = p_op_id for update;
  if not found then
    raise exception 'Operation not found' using errcode = 'P0002';
  end if;
  if v_old = p_status then
    return;
  end if;
  if v_old in ('completed', 'cancelled') and not public.is_admin() then
    raise exception 'Only an admin can reopen a finished operation' using errcode = '42501';
  end if;
  update public.operations set status = p_status where id = p_op_id;
  perform public.audit('op.status', p_op_id::text, jsonb_build_object('from', v_old, 'to', p_status));
end;
$$;

revoke execute on function public.create_operation(text, timestamptz, smallint, text, text, integer) from public, anon;
revoke execute on function public.assign_op_slot(bigint, uuid) from public, anon;
revoke execute on function public.respond_to_op(bigint, public.op_response) from public, anon;
revoke execute on function public.op_slot_locks(bigint) from public, anon;
revoke execute on function public.set_op_status(bigint, public.op_status) from public, anon;
grant execute on function public.create_operation(text, timestamptz, smallint, text, text, integer) to authenticated;
grant execute on function public.assign_op_slot(bigint, uuid) to authenticated;
grant execute on function public.respond_to_op(bigint, public.op_response) to authenticated;
grant execute on function public.op_slot_locks(bigint) to authenticated;
grant execute on function public.set_op_status(bigint, public.op_status) to authenticated;
