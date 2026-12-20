-- Ravenfall platoon site: initial schema.
-- See docs/DESIGN.md §2 (permissions) and §11 (data model).
--
-- Permission tiers:
--   guest  : signed in with Discord but not (yet) a member, e.g. an applicant
--   member : approved member (rank RCT and up)
--   leader : SL / FTL; edits ops, attendance, proposes quals/awards/promotions
--   admin  : PL / PSG; everything
-- All rules are enforced here with Row-Level Security, not only in the UI.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.tier as enum ('guest', 'member', 'leader', 'admin');
create type public.member_status as enum ('active', 'loa', 'reserve', 'discharged');
create type public.unit_kind as enum ('platoon', 'hq', 'squad', 'fireteam', 'element');
create type public.approval_status as enum ('proposed', 'approved', 'rejected');
create type public.op_status as enum ('draft', 'published', 'completed', 'cancelled');
create type public.op_response as enum ('reserve', 'absent');
create type public.attendance_state as enum ('present', 'late', 'absent', 'excused');
create type public.application_status as enum ('pending', 'approved', 'denied', 'withdrawn');
create type public.media_kind as enum ('image', 'youtube', 'twitch');

-- ---------------------------------------------------------------------------
-- Catalogues
-- ---------------------------------------------------------------------------
create table public.ranks (
  id           smallint generated always as identity primary key,
  code         text not null unique,          -- e.g. SSG
  name         text not null,                 -- e.g. Staff Sergeant
  grade        text,                          -- e.g. E-6
  sort_order   smallint not null unique,      -- higher = more senior
  insignia_url text
);

create table public.qualifications (
  id          smallint generated always as identity primary key,
  code        text not null unique,           -- e.g. MED
  name        text not null,
  description text,
  icon        text
);

create table public.roles (
  id          smallint generated always as identity primary key,
  code        text not null unique,           -- e.g. AR
  name        text not null,                  -- e.g. Automatic Rifleman
  description text,
  icon        text,
  is_leader   boolean not null default false
);

-- Quals a role needs by default (e.g. MED role needs MED qual).
create table public.role_requirements (
  role_id          smallint not null references public.roles on delete cascade,
  qualification_id smallint not null references public.qualifications on delete cascade,
  primary key (role_id, qualification_id)
);

-- Quals a rank needs before promotion to it (e.g. SGT needs FTL).
create table public.rank_requirements (
  rank_id          smallint not null references public.ranks on delete cascade,
  qualification_id smallint not null references public.qualifications on delete cascade,
  primary key (rank_id, qualification_id)
);

create table public.awards (
  id          smallint generated always as identity primary key,
  name        text not null unique,
  description text,
  ribbon_url  text,
  precedence  smallint not null default 100   -- lower = worn first
);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  discord_id   text unique,
  discord_name text not null default 'Unknown',
  avatar_url   text,
  callsign     text,
  rank_id      smallint references public.ranks,
  tier         public.tier not null default 'guest',
  status       public.member_status not null default 'active',
  timezone     text,
  bio          text,
  joined_at    timestamptz,                    -- set when an application is approved
  created_at   timestamptz not null default now(),
  constraint callsign_length check (callsign is null or char_length(callsign) between 2 and 24),
  constraint bio_length check (bio is null or char_length(bio) <= 1000)
);

-- Leave of absence. Reason is only visible to the member and leadership.
create table public.leaves (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references public.profiles on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  reason     text,
  created_at timestamptz not null default now(),
  constraint leave_dates check (ends_on >= starts_on)
);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies can call them without
-- recursing into profiles' own RLS).
-- ---------------------------------------------------------------------------
create function public.current_tier() returns public.tier
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p.tier from public.profiles p where p.id = auth.uid()),
    'guest'::public.tier)
$$;

create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_tier() in ('member', 'leader', 'admin')
$$;

create function public.is_leader() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_tier() in ('leader', 'admin')
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_tier() = 'admin'
$$;

-- ---------------------------------------------------------------------------
-- Structure: standing ORBAT
-- ---------------------------------------------------------------------------
create table public.units (
  id         smallint generated always as identity primary key,
  parent_id  smallint references public.units on delete cascade,
  name       text not null,                   -- e.g. 1-1 Rifle Squad, Alpha
  callsign   text,                            -- e.g. 1-1
  kind       public.unit_kind not null,
  sort_order smallint not null default 0
);

create table public.slots (
  id         bigint generated always as identity primary key,
  unit_id    smallint not null references public.units on delete cascade,
  role_id    smallint not null references public.roles,
  title      text,                            -- optional override of role name
  sort_order smallint not null default 0,
  member_id  uuid unique references public.profiles on delete set null
);

-- Per-slot override of required quals. If a slot has rows here they replace
-- the role's default requirements.
create table public.slot_requirements (
  slot_id          bigint not null references public.slots on delete cascade,
  qualification_id smallint not null references public.qualifications on delete cascade,
  primary key (slot_id, qualification_id)
);

-- ---------------------------------------------------------------------------
-- Records
-- ---------------------------------------------------------------------------
create table public.member_quals (
  id               bigint generated always as identity primary key,
  member_id        uuid not null references public.profiles on delete cascade,
  qualification_id smallint not null references public.qualifications on delete cascade,
  status           public.approval_status not null default 'proposed',
  proposed_by      uuid references public.profiles on delete set null,
  approved_by      uuid references public.profiles on delete set null,
  awarded_at       timestamptz,
  created_at       timestamptz not null default now(),
  unique (member_id, qualification_id)
);

create table public.member_awards (
  id          bigint generated always as identity primary key,
  member_id   uuid not null references public.profiles on delete cascade,
  award_id    smallint not null references public.awards on delete cascade,
  citation    text,
  status      public.approval_status not null default 'proposed',
  proposed_by uuid references public.profiles on delete set null,
  approved_by uuid references public.profiles on delete set null,
  awarded_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table public.promotions (
  id           bigint generated always as identity primary key,
  member_id    uuid not null references public.profiles on delete cascade,
  from_rank_id smallint references public.ranks,
  to_rank_id   smallint not null references public.ranks,
  status       public.approval_status not null default 'proposed',
  proposed_by  uuid references public.profiles on delete set null,
  approved_by  uuid references public.profiles on delete set null,
  effective_on date,
  created_at   timestamptz not null default now()
);

-- Leadership-only notes. Never visible to the member they are about.
create table public.notes (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references public.profiles on delete cascade,
  author_id  uuid references public.profiles on delete set null default auth.uid(),
  severity   smallint not null default 1 check (severity between 1 and 3),
  body       text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Operations
-- ---------------------------------------------------------------------------
create table public.operations (
  id              bigint generated always as identity primary key,
  name            text not null,
  starts_at       timestamptz not null,
  duration_min    smallint not null default 120,
  map             text,
  game_mode       text,
  status          public.op_status not null default 'draft',
  signup_cutoff   timestamptz,
  -- Five-paragraph OPORD
  situation       text,
  mission         text,
  execution       text,
  sustainment     text,
  command_signal  text,
  created_by      uuid references public.profiles on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.op_slots (
  id         bigint generated always as identity primary key,
  op_id      bigint not null references public.operations on delete cascade,
  unit_label text not null,                   -- e.g. "1-1 / Alpha"
  role_id    smallint not null references public.roles,
  title      text,
  sort_order smallint not null default 0,
  member_id  uuid references public.profiles on delete set null,
  qual_override boolean not null default false, -- a leader placed someone without the quals
  unique (op_id, member_id)
);

create table public.op_slot_requirements (
  op_slot_id       bigint not null references public.op_slots on delete cascade,
  qualification_id smallint not null references public.qualifications on delete cascade,
  primary key (op_slot_id, qualification_id)
);

create table public.op_responses (
  op_id     bigint not null references public.operations on delete cascade,
  member_id uuid not null references public.profiles on delete cascade default auth.uid(),
  response  public.op_response not null,
  primary key (op_id, member_id)
);

create table public.attendance (
  op_id       bigint not null references public.operations on delete cascade,
  member_id   uuid not null references public.profiles on delete cascade,
  state       public.attendance_state not null,
  recorded_by uuid references public.profiles on delete set null default auth.uid(),
  recorded_at timestamptz not null default now(),
  primary key (op_id, member_id)
);

-- ---------------------------------------------------------------------------
-- Recruiting, media, audit
-- ---------------------------------------------------------------------------
create table public.applications (
  id           bigint generated always as identity primary key,
  applicant_id uuid not null references public.profiles on delete cascade default auth.uid(),
  answers      jsonb not null,
  is_adult     boolean not null check (is_adult),   -- 18+ only (DESIGN.md §13)
  status       public.application_status not null default 'pending',
  review_note  text,                          -- shown to the applicant on denial
  reviewed_by  uuid references public.profiles on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
-- One open application per person.
create unique index one_pending_application
  on public.applications (applicant_id) where status = 'pending';

-- Leadership's internal comments on an application. Never shown to the applicant.
create table public.application_comments (
  id             bigint generated always as identity primary key,
  application_id bigint not null references public.applications on delete cascade,
  author_id      uuid references public.profiles on delete set null default auth.uid(),
  body           text not null,
  created_at     timestamptz not null default now()
);

create table public.media (
  id         bigint generated always as identity primary key,
  kind       public.media_kind not null,
  url        text not null,
  caption    text,
  op_id      bigint references public.operations on delete set null,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles on delete set null,
  action     text not null,
  target     text,
  details    jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- New sign-ups: create a guest profile from the Discord identity.
-- ---------------------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, discord_id, discord_name, avatar_url)
  values (
    new.id,
    coalesce(meta->>'provider_id', meta->>'sub'),
    coalesce(meta->'custom_claims'->>'global_name', meta->>'full_name', meta->>'name', 'Unknown'),
    meta->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Members may edit their own callsign, time zone and bio, but not their
-- tier, rank, status or Discord identity. Only admins change those.
create function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() or auth.uid() is null then
    return new;  -- admins, and server-side jobs without a user, may change anything
  end if;
  if new.tier is distinct from old.tier
     or new.rank_id is distinct from old.rank_id
     or new.status is distinct from old.status
     or new.joined_at is distinct from old.joined_at
     or new.discord_id is distinct from old.discord_id then
    raise exception 'Only an admin can change tier, rank, status or Discord identity'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger operations_updated_at
  before update on public.operations
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Qualification gating for op slots (DESIGN.md §9)
-- ---------------------------------------------------------------------------

-- Quals an op slot needs: its own overrides if any, otherwise the role's.
create function public.op_slot_required_quals(p_op_slot_id bigint)
returns setof smallint
language sql stable security definer set search_path = '' as $$
  select r.qualification_id from public.op_slot_requirements r
   where r.op_slot_id = p_op_slot_id
  union all
  select rr.qualification_id
    from public.op_slots s
    join public.role_requirements rr on rr.role_id = s.role_id
   where s.id = p_op_slot_id
     and not exists (select 1 from public.op_slot_requirements r where r.op_slot_id = p_op_slot_id)
$$;

-- Codes of the quals a member is missing for an op slot (empty = may claim).
create function public.missing_quals_for_op_slot(p_op_slot_id bigint, p_member_id uuid default auth.uid())
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(q.code order by q.code), '{}')
    from public.op_slot_required_quals(p_op_slot_id) req(qid)
    join public.qualifications q on q.id = req.qid
   where not exists (
     select 1 from public.member_quals mq
      where mq.member_id = p_member_id
        and mq.qualification_id = req.qid
        and mq.status = 'approved')
$$;

-- A member claims an open slot in a published op. Enforces: member tier,
-- published op, before cut-off, slot open, all required quals approved.
-- Claiming moves the member out of any other slot in the same op.
create function public.claim_op_slot(p_op_slot_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_slot    public.op_slots;
  v_op      public.operations;
  v_missing text[];
begin
  if v_uid is null or not public.is_member() then
    raise exception 'Only members can claim slots' using errcode = '42501';
  end if;

  select * into v_slot from public.op_slots where id = p_op_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;

  select * into v_op from public.operations where id = v_slot.op_id;
  if v_op.status <> 'published' then
    raise exception 'This operation is not open for sign-up' using errcode = 'P0001';
  end if;
  if now() >= coalesce(v_op.signup_cutoff, v_op.starts_at) then
    raise exception 'Sign-up for this operation has closed' using errcode = 'P0001';
  end if;
  if v_slot.member_id is not null and v_slot.member_id <> v_uid then
    raise exception 'Slot already taken' using errcode = 'P0001';
  end if;

  v_missing := public.missing_quals_for_op_slot(p_op_slot_id, v_uid);
  if cardinality(v_missing) > 0 then
    raise exception 'Slot locked. Requires: %', array_to_string(v_missing, ', ')
      using errcode = '42501';
  end if;

  update public.op_slots set member_id = null, qual_override = false
   where op_id = v_slot.op_id and member_id = v_uid and id <> p_op_slot_id;
  update public.op_slots set member_id = v_uid, qual_override = false
   where id = p_op_slot_id;
  delete from public.op_responses where op_id = v_slot.op_id and member_id = v_uid;
end;
$$;

create function public.leave_op_slot(p_op_id bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_op public.operations;
begin
  select * into v_op from public.operations where id = p_op_id;
  if not found then
    raise exception 'Operation not found' using errcode = 'P0002';
  end if;
  if now() >= coalesce(v_op.signup_cutoff, v_op.starts_at) and not public.is_leader() then
    raise exception 'Sign-up for this operation has closed; ask a leader' using errcode = 'P0001';
  end if;
  update public.op_slots set member_id = null, qual_override = false
   where op_id = p_op_id and member_id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- Public views (column-limited; run with the view owner's rights so anonymous
-- visitors can see names and ranks without reading the profiles table).
-- ---------------------------------------------------------------------------
create view public.public_roster as
  select p.id, p.callsign, p.discord_name, p.avatar_url, p.status,
         r.code as rank_code, r.name as rank_name, r.sort_order as rank_order
    from public.profiles p
    left join public.ranks r on r.id = p.rank_id
   where p.tier <> 'guest' and p.status <> 'discharged';

create view public.public_ops as
  select o.id, o.name, o.starts_at, o.duration_min, o.map, o.game_mode, o.status,
         count(s.id)::int as slots_total,
         count(s.id) filter (where s.member_id is null)::int as slots_open
    from public.operations o
    left join public.op_slots s on s.op_id = o.id
   where o.status in ('published', 'completed')
   group by o.id;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.ranks               enable row level security;
alter table public.qualifications      enable row level security;
alter table public.roles               enable row level security;
alter table public.role_requirements   enable row level security;
alter table public.rank_requirements   enable row level security;
alter table public.awards              enable row level security;
alter table public.profiles            enable row level security;
alter table public.leaves              enable row level security;
alter table public.units               enable row level security;
alter table public.slots               enable row level security;
alter table public.slot_requirements   enable row level security;
alter table public.member_quals        enable row level security;
alter table public.member_awards       enable row level security;
alter table public.promotions          enable row level security;
alter table public.notes               enable row level security;
alter table public.operations          enable row level security;
alter table public.op_slots            enable row level security;
alter table public.op_slot_requirements enable row level security;
alter table public.op_responses        enable row level security;
alter table public.attendance          enable row level security;
alter table public.applications        enable row level security;
alter table public.application_comments enable row level security;
alter table public.media               enable row level security;
alter table public.audit_log           enable row level security;

-- Catalogues and standing ORBAT: readable by everyone, edited by admins.
do $$
declare t text;
begin
  foreach t in array array['ranks','qualifications','roles','role_requirements',
                           'rank_requirements','awards','units','slots',
                           'slot_requirements','media']
  loop
    execute format('create policy "%1$s: public read" on public.%1$I for select using (true)', t);
    execute format('create policy "%1$s: admin write" on public.%1$I for all
                    using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- Profiles
create policy "profiles: self read" on public.profiles
  for select using (id = auth.uid());
create policy "profiles: members read" on public.profiles
  for select using (public.is_member());
create policy "profiles: self update" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles: admin update" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());
create policy "profiles: admin delete" on public.profiles
  for delete using (public.is_admin());

-- Leaves: own, plus leadership
create policy "leaves: self or leaders read" on public.leaves
  for select using (member_id = auth.uid() or public.is_leader());
create policy "leaves: self write" on public.leaves
  for all using (member_id = auth.uid() and public.is_member())
  with check (member_id = auth.uid() and public.is_member());
create policy "leaves: admin write" on public.leaves
  for all using (public.is_admin()) with check (public.is_admin());

-- Quals, awards, promotions: members read approved records; leaders also see
-- proposals; leaders propose; admins approve.
create policy "member_quals: read" on public.member_quals
  for select using ((public.is_member() and status = 'approved')
                    or member_id = auth.uid() or public.is_leader());
create policy "member_quals: leaders propose" on public.member_quals
  for insert with check (public.is_leader() and status = 'proposed'
                         and proposed_by = auth.uid() and approved_by is null);
create policy "member_quals: admin all" on public.member_quals
  for all using (public.is_admin()) with check (public.is_admin());

create policy "member_awards: read" on public.member_awards
  for select using ((public.is_member() and status = 'approved')
                    or member_id = auth.uid() or public.is_leader());
create policy "member_awards: leaders propose" on public.member_awards
  for insert with check (public.is_leader() and status = 'proposed'
                         and proposed_by = auth.uid() and approved_by is null);
create policy "member_awards: admin all" on public.member_awards
  for all using (public.is_admin()) with check (public.is_admin());

create policy "promotions: read" on public.promotions
  for select using ((public.is_member() and status = 'approved')
                    or member_id = auth.uid() or public.is_leader());
create policy "promotions: leaders propose" on public.promotions
  for insert with check (public.is_leader() and status = 'proposed'
                         and proposed_by = auth.uid() and approved_by is null);
create policy "promotions: admin all" on public.promotions
  for all using (public.is_admin()) with check (public.is_admin());

-- Notes: leaders and admins only; a leader never sees notes about themselves.
create policy "notes: leadership read" on public.notes
  for select using (public.is_admin() or (public.is_leader() and member_id <> auth.uid()));
create policy "notes: leadership insert" on public.notes
  for insert with check (public.is_leader() and member_id <> auth.uid()
                         and author_id = auth.uid());
create policy "notes: author or admin edit" on public.notes
  for update using (public.is_admin() or author_id = auth.uid())
  with check (public.is_admin() or author_id = auth.uid());
create policy "notes: author or admin delete" on public.notes
  for delete using (public.is_admin() or author_id = auth.uid());

-- Operations: members read published+; leaders read all and write; admins delete.
create policy "operations: members read" on public.operations
  for select using ((public.is_member() and status <> 'draft') or public.is_leader());
create policy "operations: leaders insert" on public.operations
  for insert with check (public.is_leader());
create policy "operations: leaders update" on public.operations
  for update using (public.is_leader()) with check (public.is_leader());
create policy "operations: admin delete" on public.operations
  for delete using (public.is_admin());

-- Op slots: members read; leaders manage. Members claim through claim_op_slot().
create policy "op_slots: members read" on public.op_slots
  for select using (public.is_member());
create policy "op_slots: leaders write" on public.op_slots
  for all using (public.is_leader()) with check (public.is_leader());
create policy "op_slot_requirements: members read" on public.op_slot_requirements
  for select using (public.is_member());
create policy "op_slot_requirements: leaders write" on public.op_slot_requirements
  for all using (public.is_leader()) with check (public.is_leader());

-- Op responses (reserve / absent): members read; each member manages their own.
create policy "op_responses: members read" on public.op_responses
  for select using (public.is_member());
create policy "op_responses: self write" on public.op_responses
  for all using (member_id = auth.uid() and public.is_member())
  with check (member_id = auth.uid() and public.is_member());

-- Attendance: own records plus leadership; leaders record.
create policy "attendance: self or leaders read" on public.attendance
  for select using (member_id = auth.uid() or public.is_leader());
create policy "attendance: leaders write" on public.attendance
  for all using (public.is_leader()) with check (public.is_leader());

-- Applications: applicant submits and reads their own; leaders read; admins decide.
create policy "applications: self read" on public.applications
  for select using (applicant_id = auth.uid());
create policy "applications: leaders read" on public.applications
  for select using (public.is_leader());
create policy "applications: self insert" on public.applications
  for insert with check (applicant_id = auth.uid() and status = 'pending'
                         and reviewed_by is null);
create policy "applications: admin update" on public.applications
  for update using (public.is_admin()) with check (public.is_admin());

-- Audit log: admins read. Rows are written by security-definer functions.
create policy "audit_log: admin read" on public.audit_log
  for select using (public.is_admin());

create policy "application_comments: leaders read" on public.application_comments
  for select using (public.is_leader());
create policy "application_comments: leaders insert" on public.application_comments
  for insert with check (public.is_leader() and author_id = auth.uid());
create policy "application_comments: author or admin delete" on public.application_comments
  for delete using (public.is_admin() or author_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
grant select on public.public_roster, public.public_ops to anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.claim_op_slot(bigint) from public, anon;
revoke execute on function public.leave_op_slot(bigint) from public, anon;
grant execute on function public.claim_op_slot(bigint) to authenticated;
grant execute on function public.leave_op_slot(bigint) to authenticated;
