-- Leader tools: leadership notices, op messages and nudges, duplicating
-- ops, the promotion board, qualification coverage.
-- Run with scripts/test-db.sh (after rls_test, whose admin and leader it reuses).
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
\set B '00000000-0000-0000-0000-00000000000b'
\set L1 '00000000-0000-0000-0000-0000000001a1'
\set L2 '00000000-0000-0000-0000-0000000001a2'
\set L3 '00000000-0000-0000-0000-0000000001a3'
\set LG '00000000-0000-0000-0000-0000000001a4'

insert into auth.users (id, raw_user_meta_data) values
  (:'L1', '{"provider_id":"701","full_name":"slotted"}'),
  (:'L2', '{"provider_id":"702","full_name":"silent"}'),
  (:'L3', '{"provider_id":"703","full_name":"away"}'),
  (:'LG', '{"provider_id":"704","full_name":"applicant"}');
update profiles set tier = 'member', status = 'active', rank_id = (select id from ranks where code = 'PVT'), joined_at = now() - interval '40 days'
 where id in (:'L1', :'L2', :'L3');
update profiles set status = 'active', tier = 'admin' where id = :'A';
update profiles set status = 'active', tier = 'leader' where id = :'B';
update operations set status = 'completed' where status = 'published';
delete from member_notices;
create temp view inbox as select * from member_notices where read_at is null;
create temp table t (op bigint);
grant all on t to authenticated;

-- Leadership notices -------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'LG', true);
insert into applications (answers, is_adult) values ('{"ign":"Newbie"}', true);
commit;
select pg_temp.expect(format($$select count(*) = 2 from inbox where kind = 'application' and member_id in (%L, %L)$$, :'A', :'B'), 'a new application tells leaders and admins');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'application' and member_id = %L$$, :'L1'), 'members are not told');

-- Several proposals in one statement: one notice per admin, not one each.
begin; select set_config('request.jwt.claim.sub', :'B', true);
insert into member_quals (member_id, qualification_id, status, proposed_by)
  select m, (select id from qualifications where code = 'MED'), 'proposed', :'B' from unnest(array[:'L1', :'L2']::uuid[]) m;
commit;
select pg_temp.expect(format($$select count(*) = 1 and bool_and((detail->>'count')::int = 2) from inbox where kind = 'approval' and member_id = %L$$, :'A'), 'proposals reach admins as one notice');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'approval' and member_id = %L$$, :'B'), 'leaders who are not admins are not told');
update member_quals set status = 'approved' where member_id in (:'L1', :'L2');
select pg_temp.expect($$select count(*) = 1 from inbox where kind = 'approval'$$, 'approving queues no approval notice');

-- Requests: the shop's staff, or admins when there are none.
delete from staff_assignments where shop in ('s1', 's6');
insert into staff_assignments (member_id, shop, title) values (:'B', 's6', 'Webmaster');
insert into requests (kind, requester_id, subject) values ('website', :'L1', 'Broken link');
select pg_temp.expect(format($$select count(*) = 1 and bool_and(member_id = %L) from inbox where kind = 'shop_request' and detail->>'shop' = 's6'$$, :'B'), 'a request reaches its shop staff');
insert into requests (kind, requester_id, subject) values ('records', :'L1', 'Fix my join date');
select pg_temp.expect(format($$select count(*) = 1 and bool_and(member_id = %L) from inbox where kind = 'shop_request' and detail->>'shop' = 's1'$$, :'A'), 'with no staff, admins get it');
delete from staff_assignments where member_id = :'B' and shop = 's6';
delete from member_notices;

-- Silent members, nudges and messages ----------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
insert into t select create_operation('Op Tin Owl', now() + interval '3 days');
select set_op_status((select op from t), 'published');
commit;
delete from member_notices;
insert into leaves (member_id, starts_on, ends_on) values (:'L3', current_date, current_date + 10);
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'L1', true);
select claim_op_slot((select s.id from op_slots s join roles r on r.id = s.role_id where s.op_id = (select op from t) and r.code = 'RFL' limit 1));
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'L1', true);
select pg_temp.expect('select count(*) = 0 from op_silent_members((select op from t))', 'members see no silent list');
select pg_temp.expect_error('select nudge_op((select op from t))', 'a member sends a nudge');
select pg_temp.expect_error($$select post_op_message((select op from t), 'Hello all')$$, 'a member messages the op');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect(format($$select not exists (select 1 from op_silent_members((select op from t)) where id = %L)$$, :'L1'), 'the slotted are not silent');
select pg_temp.expect(format($$select on_leave from op_silent_members((select op from t)) where id = %L$$, :'L3'), 'members on leave are flagged');
select pg_temp.expect(format($$select not on_leave from op_silent_members((select op from t)) where id = %L$$, :'L2'), 'others are not');
select pg_temp.expect('select nudge_op((select op from t)) > 0', 'a leader nudges the silent');
select pg_temp.expect_error('select nudge_op((select op from t))', 'nudging twice within 6 hours');
select post_op_message((select op from t), 'Muster 15 minutes early.');
commit;
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'op_nudge' and member_id = %L$$, :'L2'), 'the silent are nudged');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'op_nudge' and member_id in (%L, %L)$$, :'L1', :'L3'), 'the slotted and those on leave are not');
select pg_temp.expect(format($$select count(*) = 1 and bool_and(detail->>'body' = 'Muster 15 minutes early.') from inbox where kind = 'op_message' and member_id = %L$$, :'L1'), 'an op message reaches the slotted');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'op_message' and member_id = %L$$, :'L2'), 'and only them');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'L2', true);
select pg_temp.expect('select count(*) = 1 from op_messages', 'members read op messages');
commit;
begin; set local role anon;
select pg_temp.expect_error('select count(*) from op_messages', 'visitors read op messages');
commit;

-- Attendance due (scheduled job) ------------------------------------------------------
update operations set starts_at = now() - interval '5 hours', signup_cutoff = now() - interval '6 hours' where id = (select op from t);
begin; set local role service_role;
select pg_temp.expect('select queue_attendance_due() = 1', 'an op without its sheet is flagged once');
select pg_temp.expect('select queue_attendance_due() = 0', 'and only once');
commit;
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'attendance_due' and member_id = %L$$, :'B'), 'the leader who made it is told');

-- Duplicating -------------------------------------------------------------------------
update operations set situation = 'Night raid', cover_image = null where id = (select op from t);
create temp table dup (ids bigint[]);
grant all on dup to authenticated;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'L1', true);
select pg_temp.expect_error('select duplicate_operation((select op from t))', 'a member duplicates an op');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error('select duplicate_operation((select op from t), 13)', 'repeating for more than 12 weeks');
insert into dup select duplicate_operation((select op from t), 3);
commit;
select pg_temp.expect('select cardinality(ids) = 3 from dup', 'three weekly copies');
select pg_temp.expect($$select bool_and(status = 'draft' and situation = 'Night raid') and count(*) = 3 from operations where id in (select unnest(ids) from dup)$$, 'copies are drafts with the briefing');
select pg_temp.expect($$select array_agg(c.starts_at order by c.starts_at) = array[o.starts_at + interval '7 days', o.starts_at + interval '14 days', o.starts_at + interval '21 days']
  from operations c, operations o where o.id = (select op from t) and c.id in (select unnest(ids) from dup) group by o.starts_at$$, 'a week apart from the original');
select pg_temp.expect($$select (select count(*) from op_slots where op_id = (select ids[1] from dup)) = (select count(*) from op_slots where op_id = (select op from t))$$, 'slots are copied');
select pg_temp.expect($$select count(*) = 0 from op_slots where op_id in (select unnest(ids) from dup) and member_id is not null$$, 'without the people');
select pg_temp.expect($$select signup_cutoff = starts_at - (select starts_at - signup_cutoff from operations where id = (select op from t)) from operations where id = (select ids[1] from dup)$$, 'same sign-up cut-off');

-- Promotion board and coverage ----------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'L1', true);
select pg_temp.expect('select count(*) = 0 from promotion_candidates()', 'members see no promotion board');
select pg_temp.expect('select count(*) = 0 from qual_coverage()', 'members see no coverage');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect(format($$select next_rank_code is not null and days_in_rank >= 39 and not pending from promotion_candidates() where member_id = %L$$, :'L1'), 'candidates show next rank and time in rank');
select pg_temp.expect($$select holders >= 2 from qual_coverage() where code = 'MED'$$, 'coverage counts holders');
select pg_temp.expect($$select slots_needing > 0 from qual_coverage() where code = 'MED'$$, 'coverage counts slots that need it');
commit;

-- Change history ----------------------------------------------------------------------
begin; select set_config('request.jwt.claim.sub', :'A', true);
update profiles set rank_id = (select id from ranks where code = 'PFC') where id = :'L1';
commit;
select pg_temp.expect(format($$select count(*) = 1 from audit_log where action = 'rank.change' and target = %L and details->>'to' = 'PFC' and actor_id = %L$$, :'L1', :'A'), 'rank changes are logged with who did it');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect('select count(*) = 0 from audit_log', 'leaders who are not admins see no log');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select pg_temp.expect('select count(*) > 0 from audit_log', 'admins read the log');
commit;

do $$ begin raise notice 'ALL LEADER TOOLS TESTS PASSED'; end $$;
