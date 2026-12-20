-- Phase 3: standing ORBAT assignment, member records, proposals and approvals
-- (DESIGN.md §7, §8, §10). All changes go through these functions so the
-- rules live in one place and every decision is written to the audit log.

-- Ribbons are drawn from colour stripes, so no image uploads are needed.
alter table public.awards add column ribbon_colors text[] not null default '{#6b0f1a,#c8102e,#6b0f1a}';
alter table public.awards add constraint ribbon_colors_valid
  check (cardinality(ribbon_colors) between 1 and 7
         and array_to_string(ribbon_colors, ',') ~ '^(#[0-9a-fA-F]{6},?)+$');

create function public.audit(p_action text, p_target text, p_details jsonb default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, action, target, details)
  values (auth.uid(), p_action, p_target, p_details)
$$;
revoke execute on function public.audit(text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Squad scoping: a leader manages the squad their own standing slot is in.
-- ---------------------------------------------------------------------------
create function public.squad_of_unit(p_unit_id smallint)
returns smallint
language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select u.id, u.parent_id, u.kind, 0 as depth from public.units u where u.id = p_unit_id
    union all
    select p.id, p.parent_id, p.kind, up.depth + 1
      from public.units p join up on p.id = up.parent_id
     where up.depth < 10
  )
  select id from up where kind = 'squad' order by depth limit 1
$$;

create function public.can_manage_unit(p_unit_id smallint)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (
    public.is_leader() and exists (
      select 1 from public.slots s
       where s.member_id = auth.uid()
         and public.squad_of_unit(s.unit_id) is not null
         and public.squad_of_unit(s.unit_id) = public.squad_of_unit(p_unit_id)))
$$;

-- Put a member in a standing slot (or empty it with p_member_id = null).
-- A member holds at most one standing slot, so they leave their old one.
create function public.assign_slot(p_slot_id bigint, p_member_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_slot public.slots;
  v_old  public.slots;
  v_member public.profiles;
begin
  select * into v_slot from public.slots where id = p_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;
  if not public.can_manage_unit(v_slot.unit_id) then
    raise exception 'You can only assign slots in your own squad' using errcode = '42501';
  end if;

  if p_member_id is not null then
    select * into v_member from public.profiles where id = p_member_id;
    if not found or v_member.tier = 'guest' or v_member.status = 'discharged' then
      raise exception 'Only current members can hold a slot' using errcode = 'P0001';
    end if;
    select * into v_old from public.slots where member_id = p_member_id and id <> p_slot_id;
    if found and not public.can_manage_unit(v_old.unit_id) then
      raise exception 'That member holds a slot in another squad; ask an admin to move them'
        using errcode = '42501';
    end if;
    update public.slots set member_id = null where member_id = p_member_id and id <> p_slot_id;
  end if;

  update public.slots set member_id = p_member_id where id = p_slot_id;
  perform public.audit('slot.assign', p_slot_id::text,
    jsonb_build_object('member_id', p_member_id, 'previous', v_slot.member_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Proposals: leaders propose, admins approve. An admin's own proposal is
-- approved at once. Leaders cannot propose things for themselves.
-- ---------------------------------------------------------------------------
create function public.check_can_propose(p_member_id uuid)
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_leader() then
    raise exception 'Only leaders can propose' using errcode = '42501';
  end if;
  if p_member_id = auth.uid() and not public.is_admin() then
    raise exception 'You cannot propose for yourself' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_member_id and tier <> 'guest') then
    raise exception 'Not a member' using errcode = 'P0002';
  end if;
end;
$$;

create function public.propose_qual(p_member_id uuid, p_qualification_id smallint)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_existing public.member_quals;
  v_admin boolean := public.is_admin();
  v_status public.approval_status := case when public.is_admin() then 'approved' else 'proposed' end;
begin
  perform public.check_can_propose(p_member_id);
  select * into v_existing from public.member_quals
   where member_id = p_member_id and qualification_id = p_qualification_id for update;
  if found and v_existing.status = 'approved' then
    raise exception 'Already holds this qualification' using errcode = 'P0001';
  end if;
  if found and v_existing.status = 'proposed' and not v_admin then
    raise exception 'Already proposed; waiting for an admin' using errcode = 'P0001';
  end if;

  insert into public.member_quals (member_id, qualification_id, status, proposed_by, approved_by, awarded_at)
  values (p_member_id, p_qualification_id, v_status,
          coalesce(v_existing.proposed_by, auth.uid()),
          case when v_admin then auth.uid() end,
          case when v_admin then now() end)
  on conflict (member_id, qualification_id) do update
     set status = excluded.status, proposed_by = excluded.proposed_by,
         approved_by = excluded.approved_by, awarded_at = excluded.awarded_at;

  perform public.audit('qual.' || v_status, p_member_id::text,
    jsonb_build_object('qualification_id', p_qualification_id));
  return v_status::text;
end;
$$;

create function public.propose_award(p_member_id uuid, p_award_id smallint, p_citation text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := public.is_admin();
  v_status public.approval_status := case when public.is_admin() then 'approved' else 'proposed' end;
begin
  perform public.check_can_propose(p_member_id);
  if char_length(trim(coalesce(p_citation, ''))) < 5 then
    raise exception 'Write a short citation' using errcode = 'P0001';
  end if;
  insert into public.member_awards (member_id, award_id, citation, status, proposed_by, approved_by, awarded_at)
  values (p_member_id, p_award_id, left(trim(p_citation), 1000), v_status, auth.uid(),
          case when v_admin then auth.uid() end, case when v_admin then now() end);
  perform public.audit('award.' || v_status, p_member_id::text, jsonb_build_object('award_id', p_award_id));
  return v_status::text;
end;
$$;

-- Quals a member still needs for a rank (empty = eligible).
create function public.missing_quals_for_rank(p_member_id uuid, p_rank_id smallint)
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(q.code order by q.code), '{}')
    from public.rank_requirements rr
    join public.qualifications q on q.id = rr.qualification_id
   where rr.rank_id = p_rank_id
     and not exists (select 1 from public.member_quals mq
                      where mq.member_id = p_member_id
                        and mq.qualification_id = rr.qualification_id
                        and mq.status = 'approved')
$$;

create function public.apply_promotion(p_promotion_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.promotions;
  v_missing text[];
begin
  select * into v_p from public.promotions where id = p_promotion_id for update;
  if (select rank_id from public.profiles where id = v_p.member_id) is distinct from v_p.from_rank_id then
    raise exception 'Their rank has changed since this was proposed' using errcode = 'P0001';
  end if;
  v_missing := public.missing_quals_for_rank(v_p.member_id, v_p.to_rank_id);
  if cardinality(v_missing) > 0 then
    raise exception 'Not eligible yet. Requires: %', array_to_string(v_missing, ', ') using errcode = 'P0001';
  end if;
  update public.promotions
     set status = 'approved', approved_by = auth.uid(), effective_on = current_date
   where id = p_promotion_id;
  update public.profiles set rank_id = v_p.to_rank_id where id = v_p.member_id;
end;
$$;
revoke execute on function public.apply_promotion(bigint) from public, anon, authenticated;

create function public.propose_promotion(p_member_id uuid, p_to_rank_id smallint)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_from smallint;
  v_id bigint;
begin
  perform public.check_can_propose(p_member_id);
  select rank_id into v_from from public.profiles where id = p_member_id;
  if v_from is not distinct from p_to_rank_id then
    raise exception 'Already holds that rank' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.promotions where member_id = p_member_id and status = 'proposed') then
    raise exception 'A rank change is already waiting for approval' using errcode = 'P0001';
  end if;

  insert into public.promotions (member_id, from_rank_id, to_rank_id, status, proposed_by)
  values (p_member_id, v_from, p_to_rank_id, 'proposed', auth.uid())
  returning id into v_id;

  if public.is_admin() then
    perform public.apply_promotion(v_id);
    perform public.audit('promotion.approved', p_member_id::text, jsonb_build_object('to_rank_id', p_to_rank_id));
    return 'approved';
  end if;
  perform public.audit('promotion.proposed', p_member_id::text, jsonb_build_object('to_rank_id', p_to_rank_id));
  return 'proposed';
end;
$$;

-- Admin decision on a pending proposal. p_kind: 'qual', 'award' or 'promotion'.
create function public.decide_proposal(p_kind text, p_id bigint, p_approve boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can approve' using errcode = '42501';
  end if;

  if p_kind = 'qual' then
    update public.member_quals
       set status = case when p_approve then 'approved'::public.approval_status else 'rejected' end,
           approved_by = case when p_approve then auth.uid() end,
           awarded_at = case when p_approve then now() end
     where id = p_id and status = 'proposed'
    returning member_id into v_member;
  elsif p_kind = 'award' then
    update public.member_awards
       set status = case when p_approve then 'approved'::public.approval_status else 'rejected' end,
           approved_by = case when p_approve then auth.uid() end,
           awarded_at = case when p_approve then now() end
     where id = p_id and status = 'proposed'
    returning member_id into v_member;
  elsif p_kind = 'promotion' then
    select member_id into v_member from public.promotions where id = p_id and status = 'proposed';
    if v_member is not null then
      if p_approve then
        perform public.apply_promotion(p_id);
      else
        update public.promotions set status = 'rejected', approved_by = auth.uid() where id = p_id;
      end if;
    end if;
  else
    raise exception 'Unknown kind %', p_kind using errcode = '22023';
  end if;

  if v_member is null then
    raise exception 'Nothing pending with that id' using errcode = 'P0002';
  end if;
  perform public.audit(p_kind || case when p_approve then '.approved' else '.rejected' end,
                       v_member::text, jsonb_build_object('id', p_id));
end;
$$;

create function public.revoke_qual(p_member_qual_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.member_quals;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can revoke qualifications' using errcode = '42501';
  end if;
  delete from public.member_quals where id = p_member_qual_id returning * into v_row;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  perform public.audit('qual.revoked', v_row.member_id::text,
    jsonb_build_object('qualification_id', v_row.qualification_id));
end;
$$;

-- Admin: change a member's permission tier and status. Discharging frees
-- their slot. Admins cannot change their own tier (avoids locking out the unit).
create function public.set_member_admin(p_member_id uuid, p_tier public.tier, p_status public.member_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can change tier or status' using errcode = '42501';
  end if;
  select * into v_old from public.profiles where id = p_member_id for update;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if p_member_id = auth.uid() and p_tier <> v_old.tier then
    raise exception 'You cannot change your own tier' using errcode = 'P0001';
  end if;

  update public.profiles set tier = p_tier, status = p_status where id = p_member_id;
  if p_status = 'discharged' or p_tier = 'guest' then
    update public.slots set member_id = null where member_id = p_member_id;
  end if;
  perform public.audit('member.admin', p_member_id::text, jsonb_build_object(
    'tier', jsonb_build_array(v_old.tier, p_tier), 'status', jsonb_build_array(v_old.status, p_status)));
end;
$$;

-- Leaders' and members' direct writes now go through the functions above.
drop policy "member_quals: leaders propose" on public.member_quals;
drop policy "member_awards: leaders propose" on public.member_awards;
drop policy "promotions: leaders propose" on public.promotions;

do $$
declare f text;
begin
  foreach f in array array[
    'squad_of_unit(smallint)', 'can_manage_unit(smallint)', 'assign_slot(bigint, uuid)',
    'check_can_propose(uuid)', 'propose_qual(uuid, smallint)', 'propose_award(uuid, smallint, text)',
    'missing_quals_for_rank(uuid, smallint)', 'propose_promotion(uuid, smallint)',
    'decide_proposal(text, bigint, boolean)', 'revoke_qual(bigint)',
    'set_member_admin(uuid, public.tier, public.member_status)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

create index member_quals_member on public.member_quals (member_id);
create index member_awards_member on public.member_awards (member_id);
create index promotions_member on public.promotions (member_id, created_at desc);
create index notes_member on public.notes (member_id, created_at desc);
create index leaves_member on public.leaves (member_id, starts_on desc);

-- Members on a current leave of absence show as LOA on the public roster.
create or replace view public.public_roster as
  select p.id, p.callsign, p.discord_name, p.avatar_url,
         case when p.status = 'active' and exists (
                select 1 from public.leaves l
                 where l.member_id = p.id and current_date between l.starts_on and l.ends_on)
              then 'loa'::public.member_status else p.status end as status,
         r.code as rank_code, r.name as rank_name, r.sort_order as rank_order
    from public.profiles p
    left join public.ranks r on r.id = p.rank_id
   where p.tier <> 'guest' and p.status <> 'discharged';
