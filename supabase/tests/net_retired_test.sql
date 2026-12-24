-- The Net is gone, and what used to feed it still works.
-- Run with scripts/test-db.sh (after rls_test, whose admin it reuses).
\set ON_ERROR_STOP 1
do $$
declare v_id uuid := '00000000-0000-0000-0000-0000000001e1';
begin
  if to_regclass('public.comms_channels') is not null or to_regclass('public.comms_messages') is not null
     or to_regclass('public.comms_reads') is not null or to_regclass('public.push_subscriptions') is not null then
    raise exception 'FAIL The Net''s tables are still there';
  end if;
  raise notice 'PASS The Net''s tables are gone';
  insert into auth.users (id, raw_user_meta_data) values (v_id, '{"provider_id":"951","full_name":"latecomer"}');
  update profiles set tier = 'member', status = 'active' where id = v_id;
  update profiles set mentor_id = '00000000-0000-0000-0000-00000000000a' where id = v_id;
  insert into operations (name, starts_at, status) values ('After The Net', now() + interval '3 days', 'published');
  if (select count(*) from member_notices where member_id = v_id and kind in ('joined', 'mentor')) <> 2 then
    raise exception 'FAIL joining and mentor notices';
  end if;
  raise notice 'PASS joining, mentors and ops still work, with their notices';
end $$;
select 'ALL NET RETIRED TESTS PASSED';
