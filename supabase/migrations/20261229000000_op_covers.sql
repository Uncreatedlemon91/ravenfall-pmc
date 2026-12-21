-- A cover image for each op: the file name of one of the site's wallpapers
-- (public/wallpapers/<name>.webp). The site picks one at random when an op
-- or training is created; leaders can change it on the edit page.
alter table public.operations
  add column cover_image text
  check (cover_image is null or cover_image ~ '^[a-z0-9]+(-[a-z0-9]+)*\.webp$');

-- Public schedule: same columns as before, with the cover appended.
create or replace view public.public_ops as
  select o.id, o.name, o.starts_at, o.duration_min, o.map, o.game_mode, o.status,
         count(s.id)::int as slots_total,
         count(s.id) filter (where s.member_id is null)::int as slots_open,
         o.signup_cutoff,
         o.kind,
         o.cover_image
    from public.operations o
    left join public.op_slots s on s.op_id = o.id
   where o.status in ('published', 'completed')
   group by o.id;
