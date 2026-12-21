-- Engagement and retention: mentors, training events, automatic service
-- awards, after-action reports, commendations, member media, availability,
-- the handbook with quizzes, post-op feedback, squad summaries, the activity
-- feed and a log for scheduled Discord notices.

-- ---------------------------------------------------------------------------
-- Mentors: each recruit can have a leader who looks out for them.
-- ---------------------------------------------------------------------------
alter table public.profiles add column mentor_id uuid references public.profiles on delete set null;
alter table public.profiles add constraint no_self_mentor check (mentor_id is null or mentor_id <> id);

-- Members edit their own profile row, so keep mentor changes to leaders.
create function public.protect_mentor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.mentor_id is distinct from old.mentor_id and auth.uid() is not null and not public.is_leader() then
    raise exception 'Only leaders can assign mentors' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger protect_mentor before update on public.profiles
  for each row execute function public.protect_mentor();

create function public.set_mentor(p_member_id uuid, p_mentor_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_leader() then
    raise exception 'Only leaders can assign mentors' using errcode = '42501';
  end if;
  if p_mentor_id is not null and not exists (
       select 1 from public.profiles where id = p_mentor_id and tier in ('leader', 'admin')) then
    raise exception 'A mentor must be a leader' using errcode = 'P0001';
  end if;
  if p_mentor_id = p_member_id then
    raise exception 'Members cannot mentor themselves' using errcode = 'P0001';
  end if;
  update public.profiles set mentor_id = p_mentor_id where id = p_member_id and tier <> 'guest';
  if not found then
    raise exception 'Not a member' using errcode = 'P0002';
  end if;
  perform public.audit('member.mentor', p_member_id::text, jsonb_build_object('mentor_id', p_mentor_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Training events: operations of kind 'training', optionally teaching a
-- qualification. They use ordinary op slots ("Trainee"), sign-up and
-- attendance; completing one proposes the qualification for attendees.
-- ---------------------------------------------------------------------------
alter table public.operations
  add column kind text not null default 'operation' check (kind in ('operation', 'training')),
  add column qualification_id smallint references public.qualifications on delete set null;

create function public.create_training(
  p_name text, p_starts_at timestamptz, p_duration_min smallint,
  p_qualification_id smallint, p_capacity integer, p_cutoff_min integer default 60)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id   bigint;
  v_role smallint := (select id from public.roles where code = 'RFL');
begin
  if not public.is_leader() then
    raise exception 'Only leaders can schedule training' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) < 3 then
    raise exception 'Give the training a name' using errcode = 'P0001';
  end if;
  if p_capacity is null or p_capacity < 1 or p_capacity > 40 then
    raise exception 'Capacity: 1 to 40 trainees' using errcode = 'P0001';
  end if;
  if v_role is null then
    raise exception 'The Rifleman role is missing from the catalogue' using errcode = 'P0002';
  end if;

  insert into public.operations (name, starts_at, duration_min, status, signup_cutoff, created_by, kind, qualification_id)
  values (trim(p_name), p_starts_at, coalesce(p_duration_min, 90), 'draft',
          p_starts_at - make_interval(mins => greatest(coalesce(p_cutoff_min, 0), 0)),
          auth.uid(), 'training', p_qualification_id)
  returning id into v_id;

  -- Rifleman needs no qualification, so anyone can claim a trainee seat.
  insert into public.op_slots (op_id, unit_label, role_id, title, sort_order)
  select v_id, 'Training', v_role, case when n = 0 then 'Instructor' else 'Trainee' end, n
    from generate_series(0, p_capacity) n;

  perform public.audit('training.create', v_id::text, jsonb_build_object('name', p_name, 'qualification_id', p_qualification_id));
  return v_id;
end;
$$;

-- The public schedule says which entries are training.
create or replace view public.public_ops as
  select o.id, o.name, o.starts_at, o.duration_min, o.map, o.game_mode, o.status,
         count(s.id)::int as slots_total,
         count(s.id) filter (where s.member_id is null)::int as slots_open,
         o.signup_cutoff,
         o.kind
    from public.operations o
    left join public.op_slots s on s.op_id = o.id
   where o.status in ('published', 'completed')
   group by o.id;

-- ---------------------------------------------------------------------------
-- Attendance stats without the permission check, for server-side use by
-- other functions (awards, squad summaries). Not callable by the API.
-- ---------------------------------------------------------------------------
create function public.attendance_stats_unchecked(p_member_id uuid default null)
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
      -- Training is optional, so only operations count towards attendance.
      join public.operations o on o.status = 'completed' and o.kind = 'operation'
                              and o.starts_at >= m.since and o.starts_at <= now()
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
revoke execute on function public.attendance_stats_unchecked(uuid) from public, anon, authenticated;

create or replace function public.attendance_stats(p_member_id uuid default null)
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
begin
  if p_member_id is null and not public.is_leader() then
    raise exception 'Only leaders can see everyone''s attendance' using errcode = '42501';
  end if;
  if p_member_id is not null and p_member_id <> auth.uid() and not public.is_leader() then
    raise exception 'You can only see your own attendance' using errcode = '42501';
  end if;
  return query select * from public.attendance_stats_unchecked(p_member_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Automatic service awards: the site proposes them; an admin approves.
-- ---------------------------------------------------------------------------
alter table public.awards
  add column auto_rule text check (auto_rule in ('ops_attended', 'service_days', 'perfect_month')),
  add column auto_threshold integer check (auto_threshold is null or auto_threshold > 0);

insert into public.awards (name, description, precedence, ribbon_colors, auto_rule, auto_threshold) values
  ('Operations Ribbon',            'Attended 10 operations.',                                  60, '{#2a2a2e,#f07a1a,#2a2a2e}',                 'ops_attended', 10),
  ('Operations Ribbon (Silver)',   'Attended 25 operations.',                                  59, '{#2a2a2e,#c0c0c0,#f07a1a,#c0c0c0,#2a2a2e}', 'ops_attended', 25),
  ('Operations Ribbon (Gold)',     'Attended 50 operations.',                                  58, '{#2a2a2e,#d4a017,#f07a1a,#d4a017,#2a2a2e}', 'ops_attended', 50),
  ('Perfect Month',                'Attended every operation in 30 days (at least four).',     70, '{#1f3d2b,#3fb950,#1f3d2b}',                 'perfect_month', 4),
  ('Six Months'' Service',         'Six months on the roster.',                                80, '{#1b1c1f,#9b9ea6,#1b1c1f}',                 'service_days', 182),
  ('One Year''s Service',          'A year on the roster.',                                    79, '{#1b1c1f,#d4a017,#9b9ea6,#d4a017,#1b1c1f}', 'service_days', 365)
on conflict (name) do nothing;

-- Propose every automatic award a member has earned and not yet received
-- (or been refused). Returns how many were proposed. Server-side only.
create function public.propose_due_awards()
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  with stats as (select * from public.attendance_stats_unchecked(null)),
  due as (
    select p.id as member_id, a.id as award_id, a.name
      from public.profiles p
      join stats s on s.member_id = p.id
      join public.awards a on a.auto_rule is not null
     where p.tier <> 'guest' and p.status <> 'discharged'
       and case a.auto_rule
             when 'ops_attended'  then s.attended_total >= a.auto_threshold
             when 'perfect_month' then s.counted_30 >= a.auto_threshold and s.attended_30 = s.counted_30
             when 'service_days'  then p.joined_at is not null and p.joined_at <= now() - make_interval(days => a.auto_threshold)
           end
       and not exists (select 1 from public.member_awards ma where ma.member_id = p.id and ma.award_id = a.id)
  )
  insert into public.member_awards (member_id, award_id, citation, status)
  select member_id, award_id, 'Earned automatically: ' || name || '.', 'proposed' from due;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.propose_due_awards() from public, anon, authenticated;

-- Completing attendance now also proposes training qualifications and any
-- service awards that became due.
create or replace function public.complete_attendance(p_op_id bigint)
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

  if v_op.kind = 'training' and v_op.qualification_id is not null then
    insert into public.member_quals (member_id, qualification_id, status, proposed_by)
    select a.member_id, v_op.qualification_id, 'proposed', auth.uid()
      from public.attendance a
      join public.op_slots s on s.op_id = a.op_id and s.member_id = a.member_id
     where a.op_id = p_op_id and a.state in ('present', 'late')
       and coalesce(s.title, '') <> 'Instructor'
    on conflict (member_id, qualification_id) do update
       set status = 'proposed', proposed_by = excluded.proposed_by
     where public.member_quals.status = 'rejected';
  end if;
  perform public.propose_due_awards();
end;
$$;

-- ---------------------------------------------------------------------------
-- After-action reports and comments on finished ops.
-- ---------------------------------------------------------------------------
create table public.op_reports (
  op_id      bigint primary key references public.operations on delete cascade,
  author_id  uuid references public.profiles on delete set null default auth.uid(),
  summary    text not null check (char_length(summary) between 10 and 4000),
  went_well  text check (char_length(went_well) <= 2000),
  improve    text check (char_length(improve) <= 2000),
  updated_at timestamptz not null default now()
);

create table public.op_comments (
  id         bigint generated always as identity primary key,
  op_id      bigint not null references public.operations on delete cascade,
  author_id  uuid not null references public.profiles on delete cascade default auth.uid(),
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index op_comments_op on public.op_comments (op_id, created_at);

-- ---------------------------------------------------------------------------
-- Commendations: after an op, each member may commend one other attendee.
-- ---------------------------------------------------------------------------
create table public.commendations (
  id         bigint generated always as identity primary key,
  op_id      bigint not null references public.operations on delete cascade,
  from_id    uuid not null references public.profiles on delete cascade default auth.uid(),
  to_id      uuid not null references public.profiles on delete cascade,
  note       text not null check (char_length(note) between 5 and 280),
  created_at timestamptz not null default now(),
  unique (op_id, from_id),
  check (from_id <> to_id)
);
create index commendations_to on public.commendations (to_id, created_at desc);

create function public.attended(p_op_id bigint, p_member_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attendance
                  where op_id = p_op_id and member_id = p_member_id and state in ('present', 'late'))
$$;

create function public.commend(p_op_id bigint, p_to_id uuid, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_op public.operations;
begin
  if not public.is_member() then
    raise exception 'Only members can commend' using errcode = '42501';
  end if;
  select * into v_op from public.operations where id = p_op_id;
  if not found or v_op.status <> 'completed' then
    raise exception 'Commendations open once the op is completed' using errcode = 'P0001';
  end if;
  if v_op.starts_at < now() - interval '14 days' then
    raise exception 'Commendations close two weeks after the op' using errcode = 'P0001';
  end if;
  if not public.attended(p_op_id, auth.uid()) then
    raise exception 'Only members who attended can commend' using errcode = '42501';
  end if;
  if p_to_id = auth.uid() then
    raise exception 'You cannot commend yourself' using errcode = 'P0001';
  end if;
  if not public.attended(p_op_id, p_to_id) then
    raise exception 'They were not marked present on this op' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_note, ''))) < 5 then
    raise exception 'Say what they did well' using errcode = 'P0001';
  end if;
  insert into public.commendations (op_id, from_id, to_id, note)
  values (p_op_id, auth.uid(), p_to_id, left(trim(p_note), 280))
  on conflict (op_id, from_id) do update set to_id = excluded.to_id, note = excluded.note, created_at = now();
end;
$$;

-- Who attended a completed op, so members can pick whom to commend.
create function public.op_attendees(p_op_id bigint)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.member_id from public.attendance a
    join public.operations o on o.id = a.op_id and o.status = 'completed'
   where a.op_id = p_op_id and a.state in ('present', 'late') and public.is_member()
$$;

-- ---------------------------------------------------------------------------
-- Post-op feedback: a 1-5 rating and an optional comment from attendees.
-- ---------------------------------------------------------------------------
create table public.op_feedback (
  op_id      bigint not null references public.operations on delete cascade,
  member_id  uuid not null references public.profiles on delete cascade default auth.uid(),
  rating     smallint not null check (rating between 1 and 5),
  comment    text check (char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  primary key (op_id, member_id)
);

-- ---------------------------------------------------------------------------
-- Member media: screenshots and clips, approved by leaders before they show.
-- ---------------------------------------------------------------------------
alter table public.media
  add column submitted_by uuid references public.profiles on delete set null default auth.uid(),
  add column status public.approval_status not null default 'approved',
  add column featured boolean not null default false;
alter table public.media alter column status set default 'proposed';
alter table public.media add constraint media_caption_length check (caption is null or char_length(caption) <= 200);
create index media_status on public.media (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Weekly availability: UTC hours of the week (0 = Monday 00:00 UTC).
-- ---------------------------------------------------------------------------
create table public.availability (
  member_id  uuid primary key references public.profiles on delete cascade default auth.uid(),
  hours      smallint[] not null default '{}'
             check (cardinality(hours) <= 168 and 0 <= all (hours) and 167 >= all (hours)),
  updated_at timestamptz not null default now()
);

-- How many current members are free in each UTC hour of the week.
create function public.availability_heatmap()
returns table (hour smallint, members integer)
language sql stable security definer set search_path = '' as $$
  select h.hour::smallint, count(a.member_id)::int
    from generate_series(0, 167) h(hour)
    left join public.availability a on h.hour::smallint = any (a.hours)
     and exists (select 1 from public.profiles p where p.id = a.member_id and p.tier <> 'guest' and p.status = 'active')
   where public.is_leader()
   group by h.hour order by h.hour
$$;

-- ---------------------------------------------------------------------------
-- Handbook: SOPs and guides, with read tracking and optional quizzes.
-- ---------------------------------------------------------------------------
create table public.articles (
  id               smallint generated always as identity primary key,
  slug             text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title            text not null check (char_length(title) between 3 and 120),
  category         text not null default 'General' check (char_length(category) between 2 and 40),
  body             text not null default '' check (char_length(body) <= 20000),
  required         boolean not null default false,       -- part of the recruit checklist
  qualification_id smallint references public.qualifications on delete set null, -- passing the quiz proposes this
  sort_order       smallint not null default 0,
  updated_by       uuid references public.profiles on delete set null default auth.uid(),
  updated_at       timestamptz not null default now()
);

create table public.article_reads (
  member_id  uuid not null references public.profiles on delete cascade default auth.uid(),
  article_id smallint not null references public.articles on delete cascade,
  read_at    timestamptz not null default now(),
  primary key (member_id, article_id)
);

create table public.quiz_questions (
  id         bigint generated always as identity primary key,
  article_id smallint not null references public.articles on delete cascade,
  prompt     text not null check (char_length(prompt) between 3 and 300),
  options    text[] not null check (cardinality(options) between 2 and 6),
  answer     smallint not null,
  sort_order smallint not null default 0,
  check (answer >= 0 and answer < cardinality(options))
);

create table public.quiz_attempts (
  id         bigint generated always as identity primary key,
  member_id  uuid not null references public.profiles on delete cascade,
  article_id smallint not null references public.articles on delete cascade,
  score      smallint not null,
  total      smallint not null,
  passed     boolean not null,
  created_at timestamptz not null default now()
);
create index quiz_attempts_member on public.quiz_attempts (member_id, article_id, created_at desc);

-- Grade a quiz. Every answer must be right to pass; a pass on an article tied
-- to a qualification proposes it for an admin to approve.
create function public.submit_quiz(p_article_id smallint, p_answers smallint[])
returns table (score integer, total integer, passed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_article public.articles;
  v_score   integer;
  v_total   integer;
  v_recent  integer;
begin
  if not public.is_member() then
    raise exception 'Only members can take quizzes' using errcode = '42501';
  end if;
  select * into v_article from public.articles where id = p_article_id;
  if not found then
    raise exception 'Article not found' using errcode = 'P0002';
  end if;
  select count(*) into v_recent from public.quiz_attempts
   where member_id = auth.uid() and article_id = p_article_id and created_at > now() - interval '10 minutes';
  if v_recent >= 3 then
    raise exception 'Three tries in ten minutes. Re-read the article and try again shortly.' using errcode = 'P0001';
  end if;

  select count(*), count(*) filter (where q.answer = p_answers[q.rn::int])
    into v_total, v_score
    from (select qq.answer, row_number() over (order by qq.sort_order, qq.id) as rn
            from public.quiz_questions qq where qq.article_id = p_article_id) q;
  if v_total = 0 then
    raise exception 'This article has no quiz' using errcode = 'P0001';
  end if;

  insert into public.quiz_attempts (member_id, article_id, score, total, passed)
  values (auth.uid(), p_article_id, v_score, v_total, v_score = v_total);
  insert into public.article_reads (member_id, article_id) values (auth.uid(), p_article_id)
  on conflict do nothing;

  if v_score = v_total and v_article.qualification_id is not null then
    insert into public.member_quals (member_id, qualification_id, status)
    values (auth.uid(), v_article.qualification_id, 'proposed')
    on conflict (member_id, qualification_id) do update set status = 'proposed'
     where public.member_quals.status = 'rejected';
    perform public.audit('quiz.passed', auth.uid()::text,
      jsonb_build_object('article_id', p_article_id, 'qualification_id', v_article.qualification_id));
  end if;
  return query select v_score, v_total, v_score = v_total;
end;
$$;

-- The quiz with its answers, for admins editing it in the console.
create function public.quiz_for_editing(p_article_id smallint)
returns table (id bigint, prompt text, options text[], answer smallint, sort_order smallint)
language sql stable security definer set search_path = '' as $$
  select q.id, q.prompt, q.options, q.answer, q.sort_order
    from public.quiz_questions q
   where q.article_id = p_article_id and public.is_admin()
   order by q.sort_order, q.id
$$;

-- Starter content for leadership to edit in the console.
insert into public.articles (slug, title, category, required, sort_order, body) values
('code-of-conduct', 'Code of conduct', 'Start here', true, 1,
'Ravenfall is serious about the work and relaxed about everything else. These four values are the standard.

## Discipline
Fire control, comms brevity and following the plan. Freedom inside the framework, not outside it.

## Cohesion
We move as fireteams and squads. Nobody wanders off, nobody gets left behind.

## Competence
Every kit is earned through training. Qualified operators fill qualified slots.

## Respect
No toxicity on comms or off. Debrief the mistake, not the person.

**Leadership edits this page in the console.**'),
('your-first-operation', 'Your first operation', 'Start here', true, 2,
'Welcome to the platoon. Here is how your first op works.

## Before the op
- Claim an open **Rifleman** slot on the op page. Slots that need training show a lock.
- If you can''t make it after all, leave the slot or mark yourself absent so leaders can plan.
- Join the Discord voice channel at muster time with push-to-talk working.

## During the op
- Stay with your fireteam and follow your Fireteam Leader.
- Keep comms short: who you are calling, who you are, and the message.
- If you''re unsure, ask your team leader. Nobody expects you to know everything yet.

## After the op
- Leaders take attendance, and your record updates.
- Commend someone who did well, and rate the op. It helps leadership improve.

**Leadership edits this page in the console.**')
on conflict (slug) do nothing;

insert into public.quiz_questions (article_id, prompt, options, answer, sort_order)
select a.id, v.prompt, v.options, v.answer, v.sort_order
  from public.articles a,
  (values
    ('What slot should a new Recruit claim?', array['Squad Leader', 'Rifleman', 'Medic', 'Any open slot'], 1::smallint, 1::smallint),
    ('You can no longer make an op you signed up for. What do you do?',
       array['Nothing', 'Leave the slot or mark yourself absent', 'Tell someone after the op'], 1::smallint, 2::smallint),
    ('Who do you follow during the op?', array['Whoever is nearest', 'Your Fireteam Leader', 'Nobody in particular'], 1::smallint, 3::smallint)
  ) as v(prompt, options, answer, sort_order)
 where a.slug = 'your-first-operation'
   and not exists (select 1 from public.quiz_questions q where q.article_id = a.id);

-- ---------------------------------------------------------------------------
-- Squads: a summary members can see (roster size, attendance, ops).
-- ---------------------------------------------------------------------------
create function public.squad_summary(p_unit_id smallint)
returns table (members integer, attended_30 integer, counted_30 integer, commendations_30 integer)
language sql stable security definer set search_path = '' as $$
  with people as (
    select distinct s.member_id from public.slots s
     where s.member_id is not null and public.squad_of_unit(s.unit_id) = p_unit_id
  ),
  stats as (
    select st.* from public.attendance_stats_unchecked(null) st join people p on p.member_id = st.member_id
  )
  select (select count(*) from people)::int,
         coalesce((select sum(attended_30) from stats), 0)::int,
         coalesce((select sum(counted_30) from stats), 0)::int,
         (select count(*) from public.commendations c join people p on p.member_id = c.to_id
           where c.created_at > now() - interval '30 days')::int
   where public.is_member()
$$;

-- ---------------------------------------------------------------------------
-- Activity feed: recent promotions, qualifications, awards, new members and
-- completed ops. Everyone sees those; members also see commendations.
-- ---------------------------------------------------------------------------
create function public.activity_feed(p_limit integer default 20)
returns table (at timestamptz, kind text, member_id uuid, member_name text, rank_code text, detail text, op_id bigint)
language sql stable security definer set search_path = '' as $$
  with people as (
    select p.id, coalesce(p.callsign, p.discord_name) as name, r.code as rank_code
      from public.profiles p left join public.ranks r on r.id = p.rank_id
     where p.tier <> 'guest' and p.status <> 'discharged'
  ),
  events as (
    select coalesce(pr.effective_on::timestamptz, pr.created_at) as at, 'promotion' as kind, pr.member_id,
           'Promoted to ' || r.code as detail, null::bigint as op_id
      from public.promotions pr join public.ranks r on r.id = pr.to_rank_id
     where pr.status = 'approved'
    union all
    select mq.awarded_at, 'qualification', mq.member_id, 'Qualified ' || q.name, null
      from public.member_quals mq join public.qualifications q on q.id = mq.qualification_id
     where mq.status = 'approved' and mq.awarded_at is not null
    union all
    select ma.awarded_at, 'award', ma.member_id, 'Awarded the ' || a.name, null
      from public.member_awards ma join public.awards a on a.id = ma.award_id
     where ma.status = 'approved' and ma.awarded_at is not null
    union all
    select p.joined_at, 'joined', p.id, 'Joined Ravenfall', null
      from public.profiles p where p.joined_at is not null
    union all
    select o.starts_at + make_interval(mins => o.duration_min), 'op', null, o.name, o.id
      from public.operations o where o.status = 'completed'
    union all
    select c.created_at, 'commendation', c.to_id, c.note, c.op_id
      from public.commendations c where public.is_member()
  )
  select e.at, e.kind, e.member_id, pe.name, pe.rank_code, e.detail, e.op_id
    from events e left join people pe on pe.id = e.member_id
   where e.at <= now() and (e.member_id is null or pe.id is not null)
   order by e.at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- ---------------------------------------------------------------------------
-- Scheduled notices already sent (so the job never repeats one). Server only.
-- ---------------------------------------------------------------------------
create table public.notification_log (
  kind    text not null,
  key     text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, key)
);

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.op_reports       enable row level security;
alter table public.op_comments      enable row level security;
alter table public.commendations    enable row level security;
alter table public.op_feedback      enable row level security;
alter table public.availability     enable row level security;
alter table public.articles         enable row level security;
alter table public.article_reads    enable row level security;
alter table public.quiz_questions   enable row level security;
alter table public.quiz_attempts    enable row level security;
alter table public.notification_log enable row level security;

create policy "op_reports: members read" on public.op_reports for select using (public.is_member());
create policy "op_reports: leaders write" on public.op_reports for all
  using (public.is_leader()) with check (public.is_leader());

create policy "op_comments: members read" on public.op_comments for select using (public.is_member());
create policy "op_comments: members write own" on public.op_comments for insert
  with check (public.is_member() and author_id = auth.uid()
              and exists (select 1 from public.operations o where o.id = op_id and o.status = 'completed'));
create policy "op_comments: author or admin delete" on public.op_comments for delete
  using (author_id = auth.uid() or public.is_admin());

create policy "commendations: members read" on public.commendations for select using (public.is_member());
create policy "commendations: admin delete" on public.commendations for delete using (public.is_admin());

create policy "op_feedback: self or leaders read" on public.op_feedback for select
  using (member_id = auth.uid() or public.is_leader());
create policy "op_feedback: attendees write own" on public.op_feedback for insert
  with check (member_id = auth.uid() and public.attended(op_id, auth.uid()));
create policy "op_feedback: update own" on public.op_feedback for update
  using (member_id = auth.uid()) with check (member_id = auth.uid());

create policy "availability: self or leaders read" on public.availability for select
  using (member_id = auth.uid() or public.is_leader());
create policy "availability: self write" on public.availability for insert
  with check (member_id = auth.uid() and public.is_member());
create policy "availability: self update" on public.availability for update
  using (member_id = auth.uid()) with check (member_id = auth.uid());

create policy "articles: members read" on public.articles for select using (public.is_member());
create policy "articles: admin write" on public.articles for all using (public.is_admin()) with check (public.is_admin());

create policy "article_reads: self or leaders read" on public.article_reads for select
  using (member_id = auth.uid() or public.is_leader());
create policy "article_reads: self write" on public.article_reads for insert
  with check (member_id = auth.uid() and public.is_member());

create policy "quiz_questions: members read" on public.quiz_questions for select using (public.is_member());
create policy "quiz_questions: admin write" on public.quiz_questions for all using (public.is_admin()) with check (public.is_admin());

create policy "quiz_attempts: self or leaders read" on public.quiz_attempts for select
  using (member_id = auth.uid() or public.is_leader());
-- notification_log: no policies; only the service role (which bypasses RLS) uses it.

-- Media: the public sees approved items; members submit; leaders moderate.
drop policy "media: public read" on public.media;
drop policy "media: admin write" on public.media;
create policy "media: approved or own or leaders read" on public.media for select
  using (status = 'approved' or submitted_by = auth.uid() or public.is_leader());
create policy "media: members submit" on public.media for insert
  with check (public.is_member() and submitted_by = auth.uid() and status = 'proposed' and not featured);
create policy "media: leaders moderate" on public.media for update
  using (public.is_leader()) with check (public.is_leader());
create policy "media: own or leaders delete" on public.media for delete
  using (submitted_by = auth.uid() or public.is_leader());

-- Answers stay on the server: members may read every column except `answer`.
revoke select on public.quiz_questions from anon, authenticated;
grant select (id, article_id, prompt, options, sort_order) on public.quiz_questions to authenticated;
grant insert, update, delete on public.quiz_questions to authenticated;

-- notification_log is for the scheduled job only.
revoke all on public.notification_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.set_mentor(uuid, uuid) from public, anon;
revoke execute on function public.create_training(text, timestamptz, smallint, smallint, integer, integer) from public, anon;
revoke execute on function public.commend(bigint, uuid, text) from public, anon;
revoke execute on function public.attended(bigint, uuid) from public, anon;
revoke execute on function public.op_attendees(bigint) from public, anon;
revoke execute on function public.availability_heatmap() from public, anon;
revoke execute on function public.submit_quiz(smallint, smallint[]) from public, anon;
revoke execute on function public.squad_summary(smallint) from public, anon;
revoke execute on function public.quiz_for_editing(smallint) from public, anon;
grant execute on function public.quiz_for_editing(smallint) to authenticated;
grant execute on function public.set_mentor(uuid, uuid) to authenticated;
grant execute on function public.create_training(text, timestamptz, smallint, smallint, integer, integer) to authenticated;
grant execute on function public.commend(bigint, uuid, text) to authenticated;
grant execute on function public.attended(bigint, uuid) to authenticated;
grant execute on function public.op_attendees(bigint) to authenticated;
grant execute on function public.availability_heatmap() to authenticated;
grant execute on function public.submit_quiz(smallint, smallint[]) to authenticated;
grant execute on function public.squad_summary(smallint) to authenticated;
grant execute on function public.activity_feed(integer) to anon, authenticated;
grant execute on function public.propose_due_awards() to service_role;
grant execute on function public.attendance_stats_unchecked(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Storage for member uploads (Supabase only; skipped where storage is absent,
-- e.g. the plain-Postgres test database). Files live under <user id>/.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute $p$create policy "media bucket: members upload own folder" on storage.objects for insert to authenticated
      with check (bucket_id = 'media' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy "media bucket: own or leaders delete" on storage.objects for delete to authenticated
      using (bucket_id = 'media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_leader()))$p$;
  end if;
end $$;
