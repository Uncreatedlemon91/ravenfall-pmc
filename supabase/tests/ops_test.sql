-- Operations: creating ops, publishing, qualification-gated sign-up, leader
-- overrides, reserve/absent responses and cut-offs. Run with scripts/test-db.sh.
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
create function pg_temp.op_slot(op bigint, label text, role text) returns bigint language sql as $f$
  select s.id from op_slots s join roles r on r.id = s.role_id
   where s.op_id = op and s.unit_label = label and r.code = role order by s.sort_order limit 1
$f$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set E '00000000-0000-0000-0000-0000000000f1'
\set F '00000000-0000-0000-0000-0000000000f9'

-- A fresh member with no qualifications
insert into auth.users (id, raw_user_meta_data) values (:'F', '{"provider_id":"42","full_name":"fresh"}');
update profiles set tier = 'member', rank_id = (select id from ranks where code = 'RCT') where id = :'F';
create temp table t (op bigint);
grant all on t to authenticated, anon;

-- Members cannot create ops; leaders can, and get a copy of the ORBAT
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C', true);
select pg_temp.expect_error($$select create_operation('Op Nope', now() + interval '2 days')$$, 'member creates op');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error($$select create_operation('', now() + interval '2 days')$$, 'op without a name');
insert into t select create_operation('Op Iron Raven', now() + interval '2 days', 150::smallint, 'Carentan', 'Invasion', 90);
select pg_temp.expect('select count(*) = 22 from op_slots where op_id = (select op from t)', 'op gets the 22 standing slots');
select pg_temp.expect($$select count(*) = 4 from op_slots where op_id = (select op from t) and unit_label = '1-1 / Alpha'$$, 'teams labelled "1-1 / Alpha"');
select pg_temp.expect($$select unit_label = 'Platoon HQ' from op_slots where op_id = (select op from t) order by sort_order limit 1$$, 'HQ slots come first');
select pg_temp.expect($$select starts_at - signup_cutoff = interval '90 minutes' and status = 'draft' from operations where id = (select op from t)$$, 'draft with cut-off 90 min before start');
commit;

-- Drafts are hidden from members and the public
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C', true);
select pg_temp.expect('select count(*) = 0 from operations where id = (select op from t)', 'member cannot see draft');
select pg_temp.expect('select count(*) = 0 from op_slots where op_id = (select op from t)', 'member cannot see draft slots');
select pg_temp.expect('select count(*) = 0 from op_slot_locks((select op from t))', 'no slot locks for a draft');
select pg_temp.expect_error($$select claim_op_slot(pg_temp.op_slot((select op from t), '1-1 / Bravo', 'RFL'))$$, 'claim slot in draft');
select pg_temp.expect_error($$select set_op_status((select op from t), 'published')$$, 'member publishes');
commit;
begin; set local role anon;
select pg_temp.expect('select count(*) = 0 from public_ops where id = (select op from t)', 'public cannot see draft');
commit;

-- Leader publishes
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select set_op_status((select op from t), 'published');
commit;
begin; set local role anon;
select pg_temp.expect('select slots_open = 22 from public_ops where id = (select op from t)', 'public sees published op');
commit;

-- Fresh member: MED slot locked, rifleman open; reserve takes them out of a slot
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'F', true);
select pg_temp.expect($$select missing = '{MED}' and required = '{MED}' from op_slot_locks((select op from t)) where op_slot_id = pg_temp.op_slot((select op from t), '1-1 / Alpha', 'MED')$$, 'locks list missing MED');
select pg_temp.expect($$select missing = '{}' from op_slot_locks((select op from t)) where op_slot_id = pg_temp.op_slot((select op from t), '1-1 / Bravo', 'RFL')$$, 'rifleman slot open');
select pg_temp.expect_error($$select claim_op_slot(pg_temp.op_slot((select op from t), '1-1 / Alpha', 'MED'))$$, 'claim MED without qual');
select claim_op_slot(pg_temp.op_slot((select op from t), '1-1 / Bravo', 'RFL'));
select respond_to_op((select op from t), 'reserve');
select pg_temp.expect('select count(*) = 0 from op_slots where member_id = auth.uid()', 'reserve frees their slot');
select pg_temp.expect($$select response = 'reserve' from op_responses where member_id = auth.uid()$$, 'reserve recorded');
select pg_temp.expect_error($$select assign_op_slot(pg_temp.op_slot((select op from t), '1-1 / Bravo', 'RFL'), auth.uid())$$, 'member assigns op slot');
commit;

-- Leader overrides the lock; it is flagged and logged
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect(format($$select assign_op_slot(pg_temp.op_slot((select op from t), '1-1 / Alpha', 'MED'), %L)$$, :'F'), 'leader override returns true');
select pg_temp.expect(format('select qual_override from op_slots where member_id = %L', :'F'), 'slot flagged as override');
select pg_temp.expect(format('select count(*) = 0 from op_responses where member_id = %L', :'F'), 'assignment clears reserve');
select pg_temp.expect(format($$select not assign_op_slot(pg_temp.op_slot((select op from t), '1-2 / Bravo', 'RFL'), %L)$$, :'C'), 'normal assignment is not an override');
select pg_temp.expect_error(format($$select assign_op_slot(pg_temp.op_slot((select op from t), '1-2 / Alpha', 'AR'), %L)$$, :'E'), 'guest slotted');
commit;
select pg_temp.expect($$select count(*) = 1 from audit_log where action = 'op_slot.override'$$, 'override in audit log');

-- Members see who is slotted
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C', true);
select pg_temp.expect('select count(*) = 2 from op_slots where op_id = (select op from t) and member_id is not null', 'member sees the op ORBAT');
select pg_temp.expect_error($$select claim_op_slot(pg_temp.op_slot((select op from t), '1-1 / Alpha', 'MED'))$$, 'claim a taken slot');
commit;

-- After the cut-off members cannot change; leaders still can
update operations set signup_cutoff = now() - interval '1 minute' where id = (select op from t);
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C', true);
select pg_temp.expect_error($$select claim_op_slot(pg_temp.op_slot((select op from t), '1-1 / Bravo', 'RFL'))$$, 'claim after cut-off');
select pg_temp.expect_error($$select respond_to_op((select op from t), 'absent')$$, 'respond after cut-off');
select pg_temp.expect_error($$select leave_op_slot((select op from t))$$, 'leave after cut-off');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select assign_op_slot(pg_temp.op_slot((select op from t), '1-2 / Bravo', 'RFL'), null);
select pg_temp.expect(format('select count(*) = 0 from op_slots where op_id = (select op from t) and member_id = %L', :'C'), 'leader clears slot after cut-off');
-- Cancel; only admins reopen
select set_op_status((select op from t), 'cancelled');
select pg_temp.expect_error($$select set_op_status((select op from t), 'published')$$, 'leader reopens cancelled op');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_op_status((select op from t), 'published');
select pg_temp.expect($$select status = 'published' from operations where id = (select op from t)$$, 'admin reopens op');
commit;
\echo ALL OPS TESTS PASSED
