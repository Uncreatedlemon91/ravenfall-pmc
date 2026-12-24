-- The Net is retired: nothing feeds it and members can't reach it.
-- Run with scripts/test-db.sh (after rls_test, whose admin it reuses).
\set ON_ERROR_STOP 1
create function pg_temp.blocked(q text, label text) returns void language plpgsql as $f$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'PASS (blocked) %', label; return; end;
  raise exception 'FAIL % : statement was allowed', label;
end $f$;
grant execute on all functions in schema pg_temp to authenticated;

do $$
declare n bigint := (select count(*) from comms_messages) + (select count(*) from comms_channels);
        v_id uuid := '00000000-0000-0000-0000-0000000001e1';
begin
  insert into auth.users (id, raw_user_meta_data) values (v_id, '{"provider_id":"951","full_name":"latecomer"}');
  update profiles set tier = 'member', status = 'active' where id = v_id;
  update profiles set mentor_id = '00000000-0000-0000-0000-00000000000a' where id = v_id;
  insert into operations (name, starts_at, status) values ('After The Net', now() + interval '3 days', 'published');
  if (select count(*) from comms_messages) + (select count(*) from comms_channels) <> n then
    raise exception 'FAIL joining, mentors or ops still feed the channels';
  end if;
  raise notice 'PASS joining, mentors and ops still work and no longer feed the channels';
end $$;

begin; set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
select pg_temp.blocked('select * from public.comms_messages', 'reading messages');
select pg_temp.blocked('select * from public.my_channels()', 'listing channels');
select pg_temp.blocked($$select public.post_message(1, 'hi')$$, 'posting');
select pg_temp.blocked($$select public.save_push_subscription('https://x.example.com', 'k', 'a')$$, 'turning on alerts');
rollback;
select 'ALL NET RETIRED TESTS PASSED';
