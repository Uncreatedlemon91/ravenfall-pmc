-- Expose each op's sign-up cut-off on the public schedule, so the daily
-- Discord reminder ("sign-up closes soon") can run without a signed-in user.
-- New columns go at the end: create or replace view cannot reorder them.
create or replace view public.public_ops as
  select o.id, o.name, o.starts_at, o.duration_min, o.map, o.game_mode, o.status,
         count(s.id)::int as slots_total,
         count(s.id) filter (where s.member_id is null)::int as slots_open,
         o.signup_cutoff
    from public.operations o
    left join public.op_slots s on s.op_id = o.id
   where o.status in ('published', 'completed')
   group by o.id;
