-- Record-change notices: what queues a Discord notice, who can see them,
-- and that claiming hands each notice out once.
-- Run with scripts/test-db.sh (after rls_test, whose admin it reuses).
\set ON_ERROR_STOP 1
create function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $f$
begin
  begin execute sql; exception when others then raise notice 'PASS (blocked) %: %', label, sqlerrm; return; end;
  raise exception 'FAIL % : statement was allowed', label;
end $f$;
create function pg_temp.expect(sql text, label text) returns void language plpgsql as $f$
declare ok boolean;
begin execute sql into ok;
  if not coalesce(ok, false) then raise exception 'FAIL %', label; end if;
  raise notice 'PASS %', label;
end $f$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set A '00000000-0000-0000-0000-00000000000a'
\set N '00000000-0000-0000-0000-0000000000e1'
\set G '00000000-0000-0000-0000-0000000000e2'

-- staff_test answered requests: those queue a notice without the subject.
select pg_temp.expect($$select count(*) > 0 and bool_and(detail ? 'id' and detail ? 'shop' and not detail ? 'subject') from member_notices where kind = 'request'$$, 'answered requests queue a notice, subject left out');

-- Earlier tests queue notices of their own; start from a clean outbox.
update member_notices set sent_at = now() where sent_at is null;

insert into auth.users (id, raw_user_meta_data) values
  (:'N', '{"provider_id":"91","full_name":"notified"}'),
  (:'G', '{"provider_id":"92","full_name":"applicant"}');
create temp view unsent as select * from member_notices where sent_at is null;

-- Joining is not a record change worth a ping.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_member_admin(:'N', 'member', 'active');
commit;
update profiles set rank_id = (select id from ranks where code = 'RCT'), joined_at = now() where id = :'N';
select pg_temp.expect($$select count(*) = 0 from unsent$$, 'guest → member and a first rank queue nothing');

-- Rank, tier, status ---------------------------------------------------------
update profiles set rank_id = (select id from ranks where code = 'PVT') where id = :'N';
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'rank' and detail->>'to' = 'PVT' and (detail->>'up')::boolean$$, 'promotion queues a rank notice');
update profiles set rank_id = (select id from ranks where code = 'RCT') where id = :'N';
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'rank' and detail->>'to' = 'RCT' and not (detail->>'up')::boolean$$, 'demotion is marked as not up');

begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_member_admin(:'N', 'leader', 'reserve');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'tier' and detail->>'to' = 'leader'$$, 'tier change queues a notice');
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'status' and detail->>'to' = 'reserve'$$, 'status change queues a notice');
update profiles set callsign = 'Notified', bio = 'hello' where id = :'N';
select pg_temp.expect($$select count(*) = 4 from unsent$$, 'editing a callsign or bio queues nothing');

-- Slot -----------------------------------------------------------------------
create temp table v (slot_id bigint);
insert into v select id from slots where member_id is null order by id limit 1;
grant all on v to authenticated;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select assign_slot((select slot_id from v), :'N');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'slot' and detail ? 'role' and detail ? 'unit'$$, 'slot placement queues a notice with role and unit');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select assign_slot((select slot_id from v), null);
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'slot'$$, 'clearing a slot queues nothing');

-- Quals and awards: approved only ---------------------------------------------
insert into member_quals (member_id, qualification_id, status)
  select :'N', id, 'proposed' from qualifications where code = 'MED';
select pg_temp.expect($$select count(*) = 0 from unsent where kind = 'qual'$$, 'a proposed qualification queues nothing');
update member_quals set status = 'approved' where member_id = :'N';
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'qual' and detail->>'code' = 'MED'$$, 'approving a qualification queues a notice');
insert into member_awards (member_id, award_id, status)
  select :'N', id, 'approved' from awards order by id limit 1;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'award' and detail ? 'name'$$, 'an award given directly queues a notice');

-- Staff post -----------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_staff(:'N', 's6', 'Webmaster');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'staff' and detail->>'shop' = 's6'$$, 'a staff post queues a notice');

-- Guests never get notices ------------------------------------------------------
update profiles set status = 'reserve' where id = :'G';
select pg_temp.expect($$select count(*) = 0 from unsent where member_id = $$ || quote_literal(:'G'), 'guests are left out');

-- Who can see them -------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N', true);
select pg_temp.expect_error($$select count(*) from member_notices$$, 'member reads the outbox');
select pg_temp.expect_error($$select * from claim_member_notices(10)$$, 'member claims notices');
select pg_temp.expect_error($$select queue_notice(auth.uid(), 'award', '{}')$$, 'member queues a notice');
update profiles set discord_pings = false where id = auth.uid();
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select pg_temp.expect_error($$select * from claim_member_notices(10)$$, 'admin claims notices from the browser');
commit;
begin; set local role anon;
select pg_temp.expect_error($$select count(*) from member_notices$$, 'visitor reads the outbox');
commit;

-- Claiming ----------------------------------------------------------------------
begin; set local role service_role;
select pg_temp.expect($$select count(*) = 3 and bool_and(name = 'Notified') and not bool_or(pings) from claim_member_notices(3)$$, 'service role claims in batches, with name and opt-out');
select pg_temp.expect($$select count(*) = 5 from claim_member_notices(50)$$, 'the rest come in the next claim');
select pg_temp.expect($$select count(*) = 0 from claim_member_notices(50)$$, 'nothing is handed out twice');
commit;

do $$ begin raise notice 'ALL NOTICE TESTS PASSED'; end $$;
