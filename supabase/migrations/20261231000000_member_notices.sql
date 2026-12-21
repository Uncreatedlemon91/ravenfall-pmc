-- Discord notices for changes to a member's record.
--
-- Triggers write a row to member_notices whenever something about a member
-- changes that they would want to hear about: rank, tier, status, their
-- ORBAT slot, an approved qualification or award, a staff post, or an
-- answer to one of their requests. The site posts unsent notices to Discord
-- straight after the change (and the scheduled tick picks up anything left),
-- claiming each with claim_member_notices so it goes out once.
--
-- Nothing here is readable by visitors or members: only the service role
-- (SUPABASE_SECRET_KEY, server-side) can claim notices.

alter table public.profiles add column discord_pings boolean not null default true;
comment on column public.profiles.discord_pings is
  'Whether record-change notices on Discord @mention this member (they are posted either way).';

create table public.member_notices (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references public.profiles on delete cascade,
  kind       text not null check (kind in ('rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff', 'request')),
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index member_notices_unsent on public.member_notices (created_at) where sent_at is null;

alter table public.member_notices enable row level security;
revoke all on public.member_notices from anon, authenticated;

create function public.queue_notice(p_member uuid, p_kind text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.member_notices (member_id, kind, detail) values (p_member, p_kind, p_detail);
$$;
revoke execute on function public.queue_notice(uuid, text, jsonb) from public, anon, authenticated;

-- Rank, tier and status. Joining (guest → member) and discharge are left
-- out: those are announced elsewhere, or not at all.
create function public.notice_profile_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_from public.ranks;
  v_to   public.ranks;
begin
  if new.tier = 'guest' or old.tier = 'guest' then
    return new;
  end if;
  if new.rank_id is distinct from old.rank_id and old.rank_id is not null and new.rank_id is not null then
    select * into v_from from public.ranks where id = old.rank_id;
    select * into v_to from public.ranks where id = new.rank_id;
    perform public.queue_notice(new.id, 'rank', jsonb_build_object(
      'from', v_from.code, 'to', v_to.code, 'to_name', v_to.name, 'up', v_to.sort_order > v_from.sort_order));
  end if;
  if new.tier is distinct from old.tier then
    perform public.queue_notice(new.id, 'tier', jsonb_build_object('from', old.tier, 'to', new.tier));
  end if;
  if new.status is distinct from old.status and new.status <> 'discharged' then
    perform public.queue_notice(new.id, 'status', jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return new;
end;
$$;

create trigger notice_profile_change
  after update of rank_id, tier, status on public.profiles
  for each row execute function public.notice_profile_change();

-- A member placed in (or moved to) an ORBAT slot.
create function public.notice_slot_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  if new.member_id is null or new.member_id is not distinct from old.member_id then
    return new;
  end if;
  if exists (select 1 from public.profiles p where p.id = new.member_id and p.tier = 'guest') then
    return new;
  end if;
  select jsonb_build_object(
           'role', r.code, 'role_name', coalesce(new.title, r.name),
           'unit', u.name, 'unit_callsign', u.callsign, 'parent', pu.name)
    into v
    from public.roles r, public.units u
    left join public.units pu on pu.id = u.parent_id
   where r.id = new.role_id and u.id = new.unit_id;
  perform public.queue_notice(new.member_id, 'slot', coalesce(v, '{}'));
  return new;
end;
$$;

create trigger notice_slot_change
  after insert or update of member_id on public.slots
  for each row execute function public.notice_slot_change();

-- Qualifications and awards, once approved (proposals stay quiet).
create function public.notice_qual_approved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    perform public.queue_notice(new.member_id, 'qual',
      (select jsonb_build_object('code', q.code, 'name', q.name) from public.qualifications q where q.id = new.qualification_id));
  end if;
  return new;
end;
$$;

create trigger notice_qual_approved
  after insert or update of status on public.member_quals
  for each row execute function public.notice_qual_approved();

create function public.notice_award_approved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    perform public.queue_notice(new.member_id, 'award',
      (select jsonb_build_object('name', a.name) from public.awards a where a.id = new.award_id));
  end if;
  return new;
end;
$$;

create trigger notice_award_approved
  after insert or update of status on public.member_awards
  for each row execute function public.notice_award_approved();

-- Staff posts.
create function public.notice_staff_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.queue_notice(new.member_id, 'staff', jsonb_build_object('shop', new.shop, 'title', new.title));
  return new;
end;
$$;

create trigger notice_staff_post
  after insert on public.staff_assignments
  for each row execute function public.notice_staff_post();

-- Answers to a member's own request. Only the request number, kind and
-- shop go out: the subject and the decision stay on the site.
create function public.notice_request_answered() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('approved', 'denied') and old.status is distinct from new.status then
    perform public.queue_notice(new.requester_id, 'request',
      jsonb_build_object('id', new.id, 'kind', new.kind, 'shop', new.shop));
  end if;
  return new;
end;
$$;

create trigger notice_request_answered
  after update of status on public.requests
  for each row execute function public.notice_request_answered();

-- Marks up to p_limit unsent notices as sent and returns them with what the
-- sender needs to address the member. Concurrent callers skip each other's
-- rows, so each notice is returned once.
create function public.claim_member_notices(p_limit int default 50)
returns table (
  id bigint, member_id uuid, kind text, detail jsonb, created_at timestamptz,
  discord_id text, name text, pings boolean)
language sql security definer set search_path = '' as $$
  with picked as (
    select n.id from public.member_notices n
     where n.sent_at is null
     order by n.created_at, n.id
     limit greatest(1, least(p_limit, 200))
     for update skip locked
  ), sent as (
    update public.member_notices n set sent_at = now()
      from picked where n.id = picked.id
    returning n.id, n.member_id, n.kind, n.detail, n.created_at
  )
  select s.id, s.member_id, s.kind, s.detail, s.created_at,
         p.discord_id, coalesce(p.callsign, p.discord_name), p.discord_pings
    from sent s join public.profiles p on p.id = s.member_id
   order by s.created_at, s.id
$$;
revoke execute on function public.claim_member_notices(int) from public, anon, authenticated;
grant execute on function public.claim_member_notices(int) to service_role;
