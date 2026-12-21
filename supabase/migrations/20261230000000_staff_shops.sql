-- Staff shops: the unit's S1 (personnel), S3 (operations and training) and
-- S6 (communications). Members open requests; the shop's staff, leaders and
-- admins work them. Some requests change records when approved:
--   transfer    -> moves the member into the vacant slot they asked for,
--                  if they hold the slot's qualifications
--   status      -> reserve, back to active, or separation (admin only)
--   promotion   -> a rank change (applied by an admin, otherwise proposed)
--   evaluation  -> a qualification (approved by an admin, otherwise proposed)
-- Everything else is handled by hand and closed with a note.

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
create table public.staff_assignments (
  member_id  uuid not null references public.profiles on delete cascade,
  shop       text not null check (shop in ('s1', 's3', 's6')),
  title      text check (title is null or char_length(title) between 2 and 40),
  created_at timestamptz not null default now(),
  primary key (member_id, shop)
);

create function public.request_shop(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('transfer', 'status', 'promotion', 'records', 's1_other') then 's1'
    when p_kind in ('training', 'evaluation', 'op_proposal', 's3_other') then 's3'
    when p_kind in ('discord', 'website', 'suggestion') then 's6'
  end
$$;

-- Leaders and admins work every shop; assigned staff work their own.
create function public.is_staff(p_shop text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_leader() or (
    public.is_member() and exists (
      select 1 from public.staff_assignments s where s.member_id = auth.uid() and s.shop = p_shop))
$$;

-- ---------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------
create table public.requests (
  id            bigint generated always as identity primary key,
  kind          text not null check (public.request_shop(kind) is not null),
  shop          text not null generated always as (public.request_shop(kind)) stored,
  requester_id  uuid not null references public.profiles on delete cascade default auth.uid(),
  subject       text not null check (char_length(subject) between 3 and 120),
  details       text check (details is null or char_length(details) <= 2000),
  payload       jsonb not null default '{}',
  status        text not null default 'open'
                check (status in ('open', 'in_progress', 'escalated', 'approved', 'denied', 'withdrawn')),
  assignee_id   uuid references public.profiles on delete set null,
  decided_by    uuid references public.profiles on delete set null,
  decided_at    timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 1000),
  outcome       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index requests_shop_status on public.requests (shop, status, created_at desc);
create index requests_requester on public.requests (requester_id, created_at desc);
-- One open request of each kind per member.
create unique index requests_one_open on public.requests (requester_id, kind)
  where status in ('open', 'in_progress', 'escalated');

create table public.request_comments (
  id         bigint generated always as identity primary key,
  request_id bigint not null references public.requests on delete cascade,
  author_id  uuid references public.profiles on delete set null default auth.uid(),
  body       text not null check (char_length(body) between 1 and 2000),
  internal   boolean not null default false,  -- staff only; hidden from the requester
  created_at timestamptz not null default now()
);
create index request_comments_request on public.request_comments (request_id, created_at);

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
-- Codes of the quals a member is missing for a standing ORBAT slot: the
-- slot's own requirements if it has any, otherwise its role's.
create function public.missing_quals_for_slot(p_slot_id bigint, p_member_id uuid)
returns text[]
language sql stable security definer set search_path = '' as $$
  with req as (
    select r.qualification_id as qid from public.slot_requirements r where r.slot_id = p_slot_id
    union all
    select rr.qualification_id from public.slots s
      join public.role_requirements rr on rr.role_id = s.role_id
     where s.id = p_slot_id
       and not exists (select 1 from public.slot_requirements r where r.slot_id = p_slot_id))
  select coalesce(array_agg(q.code order by q.code), '{}')
    from req join public.qualifications q on q.id = req.qid
   where not exists (select 1 from public.member_quals mq
                      where mq.member_id = p_member_id and mq.qualification_id = req.qid and mq.status = 'approved')
$$;

-- Vacant standing slots, with what the signed-in member still needs for each.
create function public.vacant_slots_for_me()
returns table (slot_id bigint, missing text[])
language sql stable security definer set search_path = '' as $$
  select s.id, public.missing_quals_for_slot(s.id, auth.uid())
    from public.slots s
   where s.member_id is null and public.is_member()
$$;

create function public.submit_request(p_kind text, p_subject text, p_details text, p_payload jsonb default '{}')
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_me      public.profiles;
  v_payload jsonb := coalesce(p_payload, '{}');
  v_slot    public.slots;
  v_rank    public.ranks;
  v_id      bigint;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if not found or v_me.tier = 'guest' or v_me.status = 'discharged' then
    raise exception 'Only current members can open requests' using errcode = '42501';
  end if;
  if public.request_shop(p_kind) is null then
    raise exception 'Unknown request type' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_subject, ''))) < 3 then
    raise exception 'Give the request a short title' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.requests where requester_id = auth.uid() and kind = p_kind
               and status in ('open', 'in_progress', 'escalated')) then
    raise exception 'You already have one of these open. Add to it instead.' using errcode = 'P0001';
  end if;

  if p_kind = 'transfer' then
    select * into v_slot from public.slots where id = (v_payload->>'slot_id')::bigint;
    if not found then
      raise exception 'Choose the slot you want' using errcode = 'P0001';
    end if;
    if v_slot.member_id is not null then
      raise exception 'That slot is taken' using errcode = 'P0001';
    end if;
    v_payload := jsonb_build_object('slot_id', v_slot.id);
  elsif p_kind = 'status' then
    if v_payload->>'status' not in ('active', 'reserve', 'discharged') then
      raise exception 'Choose the status you want' using errcode = 'P0001';
    end if;
    if v_payload->>'status' = v_me.status::text then
      raise exception 'That is already your status' using errcode = 'P0001';
    end if;
    v_payload := jsonb_build_object('status', v_payload->>'status');
  elsif p_kind = 'promotion' then
    select r.* into v_rank from public.ranks r
     where r.sort_order > coalesce((select sort_order from public.ranks where id = v_me.rank_id), -1)
     order by r.sort_order limit 1;
    if not found then
      raise exception 'You already hold the highest rank' using errcode = 'P0001';
    end if;
    v_payload := jsonb_build_object('rank_id', v_rank.id);
  elsif p_kind in ('training', 'evaluation') then
    if not exists (select 1 from public.qualifications where id = (v_payload->>'qualification_id')::smallint) then
      raise exception 'Choose a qualification' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.member_quals where member_id = auth.uid()
                 and qualification_id = (v_payload->>'qualification_id')::smallint and status = 'approved') then
      raise exception 'You already hold that qualification' using errcode = 'P0001';
    end if;
    v_payload := jsonb_build_object('qualification_id', (v_payload->>'qualification_id')::smallint);
  else
    v_payload := '{}';
  end if;

  insert into public.requests (kind, requester_id, subject, details, payload)
  values (p_kind, auth.uid(), trim(p_subject), nullif(trim(coalesce(p_details, '')), ''), v_payload)
  returning id into v_id;
  perform public.audit('request.opened', v_id::text, jsonb_build_object('kind', p_kind));
  return v_id;
end;
$$;

create function public.withdraw_request(p_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.requests set status = 'withdrawn', updated_at = now()
   where id = p_id and requester_id = auth.uid() and status in ('open', 'in_progress', 'escalated');
  if not found then
    raise exception 'Only your own open requests can be withdrawn' using errcode = 'P0001';
  end if;
end;
$$;

create function public.comment_request(p_id bigint, p_body text, p_internal boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req   public.requests;
  v_staff boolean;
begin
  select * into v_req from public.requests where id = p_id;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  v_staff := public.is_staff(v_req.shop);
  if not v_staff and v_req.requester_id is distinct from auth.uid() then
    raise exception 'You cannot comment on this request' using errcode = '42501';
  end if;
  if p_internal and not v_staff then
    raise exception 'Only staff can leave internal notes' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write something first' using errcode = 'P0001';
  end if;
  insert into public.request_comments (request_id, body, internal) values (p_id, trim(p_body), coalesce(p_internal, false));
  update public.requests set updated_at = now() where id = p_id;
end;
$$;

-- Staff triage: 'claim' (assign to me, in progress) or 'escalate' (to command).
create function public.triage_request(p_id bigint, p_action text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests;
begin
  select * into v_req from public.requests where id = p_id for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if not public.is_staff(v_req.shop) then
    raise exception 'Only staff can work this request' using errcode = '42501';
  end if;
  if v_req.status not in ('open', 'in_progress', 'escalated') then
    raise exception 'This request is closed' using errcode = 'P0001';
  end if;
  if p_action = 'claim' then
    update public.requests set assignee_id = auth.uid(),
           status = case when status = 'escalated' then status else 'in_progress' end, updated_at = now()
     where id = p_id;
  elsif p_action = 'escalate' then
    update public.requests set status = 'escalated', updated_at = now() where id = p_id;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  perform public.audit('request.' || p_action, p_id::text, null);
end;
$$;

-- Approve or deny, applying the request's effect. Returns what happened.
create function public.decide_request(p_id bigint, p_approve boolean, p_note text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_req     public.requests;
  v_member  public.profiles;
  v_slot    public.slots;
  v_admin   boolean := public.is_admin();
  v_outcome text;
  v_qual    smallint;
  v_rank    smallint;
  v_promo   bigint;
  v_missing text[];
begin
  select * into v_req from public.requests where id = p_id for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if not public.is_staff(v_req.shop) then
    raise exception 'Only staff can decide this request' using errcode = '42501';
  end if;
  if v_req.status not in ('open', 'in_progress', 'escalated') then
    raise exception 'This request is already closed' using errcode = 'P0001';
  end if;
  if v_req.requester_id = auth.uid() and not v_admin then
    raise exception 'Someone else has to decide your own request' using errcode = '42501';
  end if;
  if v_req.status = 'escalated' and not v_admin then
    raise exception 'This request is with command; an admin decides it' using errcode = '42501';
  end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Say why it was denied' using errcode = 'P0001';
  end if;

  select * into v_member from public.profiles where id = v_req.requester_id;

  if p_approve then
    if v_req.kind = 'transfer' then
      select * into v_slot from public.slots where id = (v_req.payload->>'slot_id')::bigint for update;
      if not found then
        raise exception 'That slot no longer exists' using errcode = 'P0001';
      end if;
      if v_slot.member_id is not null and v_slot.member_id <> v_member.id then
        raise exception 'That slot has been filled since; deny or ask them to pick another' using errcode = 'P0001';
      end if;
      if v_member.status = 'discharged' or v_member.tier = 'guest' then
        raise exception 'They are no longer a current member' using errcode = 'P0001';
      end if;
      v_missing := public.missing_quals_for_slot(v_slot.id, v_member.id);
      if cardinality(v_missing) > 0 then
        raise exception 'Not qualified for that slot yet. Requires: %', array_to_string(v_missing, ', ') using errcode = 'P0001';
      end if;
      update public.slots set member_id = null where member_id = v_member.id and id <> v_slot.id;
      update public.slots set member_id = v_member.id where id = v_slot.id;
      perform public.audit('slot.assign', v_slot.id::text, jsonb_build_object('member_id', v_member.id, 'request', p_id));
      v_outcome := 'Moved into the slot.';

    elsif v_req.kind = 'status' then
      if not v_admin then
        raise exception 'Status changes need an admin: send it to command' using errcode = '42501';
      end if;
      update public.profiles set status = (v_req.payload->>'status')::public.member_status where id = v_member.id;
      if v_req.payload->>'status' = 'discharged' then
        update public.slots set member_id = null where member_id = v_member.id;
      end if;
      perform public.audit('member.status', v_member.id::text,
        jsonb_build_object('status', jsonb_build_array(v_member.status, v_req.payload->>'status'), 'request', p_id));
      v_outcome := 'Status changed.';

    elsif v_req.kind = 'promotion' then
      v_rank := (v_req.payload->>'rank_id')::smallint;
      v_missing := public.missing_quals_for_rank(v_member.id, v_rank);
      if cardinality(v_missing) > 0 then
        raise exception 'Not eligible yet. Requires: %', array_to_string(v_missing, ', ') using errcode = 'P0001';
      end if;
      if exists (select 1 from public.promotions where member_id = v_member.id and status = 'proposed') then
        raise exception 'A rank change is already waiting for approval' using errcode = 'P0001';
      end if;
      insert into public.promotions (member_id, from_rank_id, to_rank_id, status, proposed_by)
      values (v_member.id, v_member.rank_id, v_rank, 'proposed', auth.uid())
      returning id into v_promo;
      if v_admin then
        perform public.apply_promotion(v_promo);
        v_outcome := 'Promoted.';
      else
        v_outcome := 'Promotion proposed; an admin signs it off.';
      end if;
      perform public.audit(case when v_admin then 'promotion.approved' else 'promotion.proposed' end,
        v_member.id::text, jsonb_build_object('to_rank_id', v_rank, 'request', p_id));

    elsif v_req.kind = 'evaluation' then
      v_qual := (v_req.payload->>'qualification_id')::smallint;
      insert into public.member_quals (member_id, qualification_id, status, proposed_by, approved_by, awarded_at)
      values (v_member.id, v_qual, case when v_admin then 'approved'::public.approval_status else 'proposed' end,
              auth.uid(), case when v_admin then auth.uid() end, case when v_admin then now() end)
      on conflict (member_id, qualification_id) do update
        set status = case when public.member_quals.status = 'approved' then 'approved'::public.approval_status
                          else excluded.status end,
            proposed_by = excluded.proposed_by,
            approved_by = coalesce(public.member_quals.approved_by, excluded.approved_by),
            awarded_at = coalesce(public.member_quals.awarded_at, excluded.awarded_at);
      v_outcome := case when v_admin then 'Qualification awarded.' else 'Qualification proposed; an admin signs it off.' end;
      perform public.audit(case when v_admin then 'qual.approved' else 'qual.proposed' end,
        v_member.id::text, jsonb_build_object('qualification_id', v_qual, 'request', p_id));
    else
      v_outcome := 'Approved.';
    end if;
  else
    v_outcome := 'Denied.';
  end if;

  update public.requests
     set status = case when p_approve then 'approved' else 'denied' end,
         decided_by = auth.uid(), decided_at = now(), updated_at = now(),
         decision_note = nullif(trim(coalesce(p_note, '')), ''),
         outcome = v_outcome,
         assignee_id = coalesce(assignee_id, auth.uid())
   where id = p_id;
  perform public.audit(case when p_approve then 'request.approved' else 'request.denied' end, p_id::text,
    jsonb_build_object('kind', v_req.kind));
  return v_outcome;
end;
$$;

-- Admin: put a member on a shop's staff (or take them off with p_title = null and p_remove).
create function public.set_staff(p_member_id uuid, p_shop text, p_title text, p_remove boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can assign staff' using errcode = '42501';
  end if;
  if p_shop not in ('s1', 's3', 's6') then
    raise exception 'Unknown shop' using errcode = '22023';
  end if;
  if p_remove then
    delete from public.staff_assignments where member_id = p_member_id and shop = p_shop;
  else
    if not exists (select 1 from public.profiles where id = p_member_id and tier <> 'guest' and status <> 'discharged') then
      raise exception 'Only current members can be staff' using errcode = 'P0001';
    end if;
    insert into public.staff_assignments (member_id, shop, title)
    values (p_member_id, p_shop, nullif(trim(coalesce(p_title, '')), ''))
    on conflict (member_id, shop) do update set title = excluded.title;
  end if;
  perform public.audit(case when p_remove then 'staff.removed' else 'staff.assigned' end, p_member_id::text,
    jsonb_build_object('shop', p_shop, 'title', p_title));
end;
$$;

-- Discharged members leave their staff posts.
create function public.drop_staff_on_discharge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'discharged' or new.tier = 'guest' then
    delete from public.staff_assignments where member_id = new.id;
  end if;
  return new;
end;
$$;
create trigger drop_staff_on_discharge after update of status, tier on public.profiles
  for each row execute function public.drop_staff_on_discharge();

-- ---------------------------------------------------------------------------
-- Row-Level Security: reads only. Every write goes through the functions above.
-- ---------------------------------------------------------------------------
alter table public.staff_assignments enable row level security;
alter table public.requests          enable row level security;
alter table public.request_comments  enable row level security;

create policy "staff: members read" on public.staff_assignments for select using (public.is_member());

create policy "requests: own or staff read" on public.requests for select
  using (requester_id = auth.uid() or public.is_staff(shop));

create policy "request_comments: read" on public.request_comments for select
  using (exists (
    select 1 from public.requests r where r.id = request_id
       and (public.is_staff(r.shop) or (r.requester_id = auth.uid() and not internal))));

revoke insert, update, delete on public.staff_assignments, public.requests, public.request_comments from anon, authenticated;
revoke select on public.staff_assignments, public.requests, public.request_comments from anon;

do $$
declare f text;
begin
  foreach f in array array[
    'is_staff(text)', 'missing_quals_for_slot(bigint, uuid)', 'vacant_slots_for_me()', 'submit_request(text, text, text, jsonb)', 'withdraw_request(bigint)',
    'comment_request(bigint, text, boolean)', 'triage_request(bigint, text)',
    'decide_request(bigint, boolean, text)', 'set_staff(uuid, text, text, boolean)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
