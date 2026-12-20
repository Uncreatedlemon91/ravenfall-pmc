-- Phase 2: recruitment pipeline (DESIGN.md §6).
-- Applicant submits → leadership comments → admin approves (applicant becomes
-- a Recruit member) or denies (with a note the applicant can read).

-- Approve: the applicant becomes a member at rank RCT. Their in-game name
-- becomes their callsign and their time zone is copied, if not already set.
create function public.approve_application(p_application_id bigint, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_app public.applications;
  v_ign text;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can approve applications' using errcode = '42501';
  end if;

  select * into v_app from public.applications where id = p_application_id for update;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'Application is already %', v_app.status using errcode = 'P0001';
  end if;

  update public.applications
     set status = 'approved', review_note = nullif(trim(p_note), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_application_id;

  v_ign := left(trim(v_app.answers->>'ign'), 24);
  update public.profiles p
     set tier      = case when p.tier = 'guest' then 'member'::public.tier else p.tier end,
         rank_id   = coalesce(p.rank_id, (select id from public.ranks where code = 'RCT')),
         status    = 'active',
         joined_at = coalesce(p.joined_at, now()),
         callsign  = coalesce(p.callsign, case when char_length(v_ign) >= 2 then v_ign end),
         timezone  = coalesce(p.timezone, nullif(v_app.answers->>'timezone', ''))
   where p.id = v_app.applicant_id;

  insert into public.audit_log (actor_id, action, target, details)
  values (auth.uid(), 'application.approve', v_app.applicant_id::text,
          jsonb_build_object('application_id', p_application_id));
end;
$$;

create function public.deny_application(p_application_id bigint, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_app public.applications;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can deny applications' using errcode = '42501';
  end if;

  select * into v_app from public.applications where id = p_application_id for update;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'Application is already %', v_app.status using errcode = 'P0001';
  end if;

  update public.applications
     set status = 'denied', review_note = nullif(trim(p_note), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_application_id;

  insert into public.audit_log (actor_id, action, target, details)
  values (auth.uid(), 'application.deny', v_app.applicant_id::text,
          jsonb_build_object('application_id', p_application_id));
end;
$$;

-- The applicant withdraws their own pending application.
create function public.withdraw_application(p_application_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.applications
     set status = 'withdrawn'
   where id = p_application_id
     and applicant_id = auth.uid()
     and status = 'pending';
  if not found then
    raise exception 'No pending application of yours with that id' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.approve_application(bigint, text) from public, anon;
revoke execute on function public.deny_application(bigint, text) from public, anon;
revoke execute on function public.withdraw_application(bigint) from public, anon;
grant execute on function public.approve_application(bigint, text) to authenticated;
grant execute on function public.deny_application(bigint, text) to authenticated;
grant execute on function public.withdraw_application(bigint) to authenticated;

-- Only members may apply once: block applications from existing members.
create function public.check_application_applicant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles p
              where p.id = new.applicant_id and p.tier <> 'guest') then
    raise exception 'You are already a member of Ravenfall' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger check_application_applicant
  before insert on public.applications
  for each row execute function public.check_application_applicant();

create index applications_status_created on public.applications (status, created_at desc);
create index application_comments_application on public.application_comments (application_id, created_at);
