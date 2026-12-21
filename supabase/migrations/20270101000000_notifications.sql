-- The site's notification inbox.
--
-- member_notices (20261231000000) was an outbox the site posted to Discord.
-- Notices now stay on the site instead: each member reads their own under
-- the bell in the header (/notifications) and marks them read. The triggers
-- that write them stay, and a few more kinds are added: joining the unit,
-- staff replies to your request, commendations, and mentor pairings.

drop function public.claim_member_notices(int);
alter table public.profiles drop column discord_pings;

drop index public.member_notices_unsent;
alter table public.member_notices drop column sent_at;
alter table public.member_notices add column read_at timestamptz;
create index member_notices_inbox on public.member_notices (member_id, created_at desc);
create index member_notices_unread on public.member_notices (member_id) where read_at is null;

alter table public.member_notices drop constraint member_notices_kind_check;
alter table public.member_notices add constraint member_notices_kind_check check (kind in (
  'joined', 'rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff',
  'request', 'request_reply', 'commendation', 'mentor', 'mentee'));

-- Members read their own notices; nobody writes them directly.
grant select on public.member_notices to authenticated;
create policy "member_notices: own" on public.member_notices
  for select to authenticated using (member_id = auth.uid());

-- Marks the caller's notices read: the ones listed, or all of them.
create function public.mark_notices_read(p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  update public.member_notices set read_at = now()
   where member_id = auth.uid() and read_at is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.mark_notices_read(bigint[]) from public, anon;
grant execute on function public.mark_notices_read(bigint[]) to authenticated;

-- Read notices go after 90 days, unread ones after a year (scheduled job).
create function public.prune_notices() returns integer
language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.member_notices
     where (read_at is not null and created_at < now() - interval '90 days')
        or created_at < now() - interval '1 year'
    returning 1)
  select count(*)::int from gone
$$;
revoke execute on function public.prune_notices() from public, anon, authenticated;
grant execute on function public.prune_notices() to service_role;

-- Profiles: as before, plus a welcome on joining and mentor pairings.
create or replace function public.notice_profile_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_from public.ranks;
  v_to   public.ranks;
  v_name text;
begin
  if old.tier = 'guest' and new.tier <> 'guest' then
    perform public.queue_notice(new.id, 'joined', '{}');
    return new;
  end if;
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
  if new.mentor_id is distinct from old.mentor_id and new.mentor_id is not null then
    select coalesce(callsign, discord_name) into v_name from public.profiles where id = new.mentor_id;
    perform public.queue_notice(new.id, 'mentor', jsonb_build_object('mentor_id', new.mentor_id, 'name', v_name));
    perform public.queue_notice(new.mentor_id, 'mentee',
      jsonb_build_object('member_id', new.id, 'name', coalesce(new.callsign, new.discord_name)));
  end if;
  return new;
end;
$$;

drop trigger notice_profile_change on public.profiles;
create trigger notice_profile_change
  after update of rank_id, tier, status, mentor_id on public.profiles
  for each row execute function public.notice_profile_change();

-- A staff reply on your request (not internal notes, not your own comments).
create function public.notice_request_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.requests;
begin
  if new.internal then
    return new;
  end if;
  select * into v_req from public.requests where id = new.request_id;
  if found and new.author_id is distinct from v_req.requester_id then
    perform public.queue_notice(v_req.requester_id, 'request_reply',
      jsonb_build_object('id', v_req.id, 'kind', v_req.kind, 'shop', v_req.shop));
  end if;
  return new;
end;
$$;

create trigger notice_request_reply
  after insert on public.request_comments
  for each row execute function public.notice_request_reply();

-- A commendation from a teammate after an op.
create function public.notice_commendation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.queue_notice(new.to_id, 'commendation', coalesce((
    select jsonb_build_object('op_id', o.id, 'op', o.name, 'from', coalesce(p.callsign, p.discord_name), 'note', new.note)
      from public.operations o, public.profiles p
     where o.id = new.op_id and p.id = new.from_id), '{}'));
  return new;
end;
$$;

create trigger notice_commendation
  after insert on public.commendations
  for each row execute function public.notice_commendation();
