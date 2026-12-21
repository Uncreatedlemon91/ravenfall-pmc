-- Staff shops: requests, staff permissions and what approval changes.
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
\set M1 '00000000-0000-0000-0000-0000000000d1'
\set M2 '00000000-0000-0000-0000-0000000000d2'
\set S '00000000-0000-0000-0000-0000000000d3'
\set G '00000000-0000-0000-0000-0000000000d4'

insert into auth.users (id, raw_user_meta_data) values
  (:'M1', '{"provider_id":"81","full_name":"mover"}'),
  (:'M2', '{"provider_id":"82","full_name":"bystander"}'),
  (:'S',  '{"provider_id":"83","full_name":"clerk"}'),
  (:'G',  '{"provider_id":"84","full_name":"visitor"}');
update profiles set tier = 'member', joined_at = now(), rank_id = (select id from ranks where code = 'RCT')
 where id in (:'M1', :'M2', :'S');

create temp table r (kind text, id bigint);
grant all on r to authenticated;
create temp table v (slot_id bigint);
insert into v select id from slots where member_id is null and missing_quals_for_slot(id, :'M1') = '{}' order by id limit 1;
create temp table hard (slot_id bigint);
insert into hard select id from slots where member_id is null and cardinality(missing_quals_for_slot(id, :'M2')) > 0 order by id limit 1;
grant all on hard to authenticated;
grant all on v to authenticated;

-- Staff assignments ----------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error(format($$select set_staff(%L, 's1', 'S1 Clerk')$$, :'S'), 'leader assigns staff');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_staff(:'S', 's1', 'S1 Clerk');
select pg_temp.expect_error(format($$select set_staff(%L, 's1', 'Clerk')$$, :'G'), 'guest made staff');
select pg_temp.expect_error(format($$select set_staff(%L, 's9', 'Clerk')$$, :'M2'), 'unknown shop');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M2', true);
select pg_temp.expect($$select count(*) = 1 from staff_assignments where shop = 's1'$$, 'members see who staffs each shop');
select pg_temp.expect_error($$insert into staff_assignments (member_id, shop) values (auth.uid(), 's1')$$, 'member adds self to staff');
commit;

-- Opening requests -----------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'G', true);
select pg_temp.expect_error($$select submit_request('website', 'Cannot sign in', null)$$, 'guest opens a request');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect_error($$select submit_request('nonsense', 'Hello there', null)$$, 'unknown request type');
select pg_temp.expect_error($$select submit_request('transfer', 'Move me', null, '{}')$$, 'transfer without a slot');
select pg_temp.expect_error($$select submit_request('status', 'Reserve', null, '{"status":"active"}')$$, 'status already held');
select pg_temp.expect_error($$select submit_request('website', 'x', null)$$, 'request without a title');
insert into r select 'transfer', submit_request('transfer', 'Move me to the vacant slot', 'EU evenings', jsonb_build_object('slot_id', (select slot_id from v)));
select pg_temp.expect_error(format($$select submit_request('transfer', 'Again', null, %L)$$, jsonb_build_object('slot_id', (select slot_id from v))), 'second open request of the same kind');
insert into r select 'status', submit_request('status', 'Going to reserve', 'Exams', '{"status":"reserve"}');
insert into r select 'promotion', submit_request('promotion', 'Promotion review', null);
insert into r select 'evaluation', submit_request('evaluation', 'Medic check ride', null, jsonb_build_object('qualification_id', (select id from qualifications where code = 'MED')));
insert into r select 'website', submit_request('website', 'Avatar does not update', 'Since Tuesday');
select pg_temp.expect($$select shop = 's1' and status = 'open' from requests where id = (select id from r where kind = 'transfer')$$, 'transfer goes to S1');
select pg_temp.expect($$select shop = 's3' from requests where id = (select id from r where kind = 'evaluation')$$, 'evaluation goes to S3');
select pg_temp.expect($$select shop = 's6' from requests where id = (select id from r where kind = 'website')$$, 'website issue goes to S6');
select pg_temp.expect($$select payload->>'rank_id' = (select id::text from ranks where code = 'PVT') from requests where id = (select id from r where kind = 'promotion')$$, 'promotion review targets the next rank');
select pg_temp.expect_error($$insert into requests (kind, subject) values ('website', 'Direct insert')$$, 'member inserts a request directly');
select pg_temp.expect_error($$update requests set status = 'approved' where requester_id = auth.uid()$$, 'member approves own request');
commit;

-- Who sees what --------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M2', true);
select pg_temp.expect($$select count(*) = 0 from requests where requester_id <> auth.uid()$$, 'members do not see others'' requests');
select pg_temp.expect($$select count(*) > 0 and bool_or(cardinality(missing) > 0) from vacant_slots_for_me()$$, 'members see vacant slots and what each needs');
insert into r select 'hard', submit_request('transfer', 'Platoon leader please', null, jsonb_build_object('slot_id', (select slot_id from hard)));
select pg_temp.expect_error(format($$select comment_request(%s, 'Me too')$$, (select id from r where kind = 'website')), 'member comments on another''s request');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'S', true);
select pg_temp.expect($$select count(*) = 4 and bool_and(shop = 's1') from requests where requester_id <> auth.uid()$$, 'S1 staff see only S1 requests');
select pg_temp.expect_error(format($$select triage_request(%s, 'claim')$$, (select id from r where kind = 'website')), 'S1 staff work an S6 request');
select triage_request((select id from r where kind = 'transfer'), 'claim');
select pg_temp.expect(format($$select status = 'in_progress' and assignee_id = %L from requests where id = %s$$, :'S', (select id from r where kind = 'transfer')), 'staff claim a request');
select comment_request((select id from r where kind = 'transfer'), 'Checking with the squad leader', true);
select comment_request((select id from r where kind = 'transfer'), 'Looks fine, approving shortly');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect(format($$select count(*) = 1 from request_comments where request_id = %s$$, (select id from r where kind = 'transfer')), 'requester sees replies but not internal notes');
select pg_temp.expect_error(format($$select comment_request(%s, 'Secret', true)$$, (select id from r where kind = 'transfer')), 'requester leaves an internal note');
select comment_request((select id from r where kind = 'transfer'), 'Thanks');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect($$select count(*) >= 5 from requests where requester_id = '00000000-0000-0000-0000-0000000000d1'$$, 'leaders see every shop');
commit;

-- Deciding -------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'S', true);
select pg_temp.expect_error(format($$select decide_request(%s, false)$$, (select id from r where kind = 'transfer')), 'deny without a reason');
select pg_temp.expect_error(format($$select decide_request(%s, true)$$, (select id from r where kind = 'hard')), 'transfer into a slot they are not qualified for');
select pg_temp.expect(format($$select decide_request(%s, true) = 'Moved into the slot.'$$, (select id from r where kind = 'transfer')), 'staff approve a transfer');
select pg_temp.expect(format($$select member_id = %L from slots where id = (select slot_id from v)$$, :'M1'), 'the member now holds the slot');
select pg_temp.expect_error(format($$select decide_request(%s, true)$$, (select id from r where kind = 'transfer')), 'decide a closed request');
select pg_temp.expect_error(format($$select decide_request(%s, true)$$, (select id from r where kind = 'status')), 'staff (not admin) change status');
select triage_request((select id from r where kind = 'status'), 'escalate');
select pg_temp.expect_error(format($$select decide_request(%s, false, 'No')$$, (select id from r where kind = 'status')), 'staff decide an escalated request');
select pg_temp.expect_error(format($$select decide_request(%s, true)$$, (select id from r where kind = 'promotion')), 'promotion before selection');
commit;
insert into member_quals (member_id, qualification_id, status, awarded_at)
values (:'M1', (select id from qualifications where code = 'RASP'), 'approved', now());
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'S', true);
select pg_temp.expect(format($$select decide_request(%s, true) like 'Promotion proposed%%'$$, (select id from r where kind = 'promotion')), 'staff endorse a promotion review');
commit;
select pg_temp.expect(format($$select exists (select 1 from promotions where member_id = %L and status = 'proposed')$$, :'M1'), 'the promotion waits for an admin');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select pg_temp.expect(format($$select decide_request(%s, true) = 'Status changed.'$$, (select id from r where kind = 'status')), 'admin approves an escalated status change');
select pg_temp.expect(format($$select status = 'reserve' from profiles where id = %L$$, :'M1'), 'member is now reserve');
select pg_temp.expect(format($$select decide_request(%s, true) = 'Qualification awarded.'$$, (select id from r where kind = 'evaluation')), 'admin approves an evaluation');
select pg_temp.expect(format($$select status = 'approved' from member_quals where member_id = %L and qualification_id = (select id from qualifications where code = 'MED')$$, :'M1'), 'qualification is on their record');
select pg_temp.expect(format($$select decide_request(%s, false, 'Fixed on our side; clear your cache') = 'Denied.'$$, (select id from r where kind = 'website')), 'admin closes an S6 issue');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect_error(format($$select withdraw_request(%s)$$, (select id from r where kind = 'website')), 'withdraw a closed request');
insert into r select 'suggestion', submit_request('suggestion', 'Weekly recon course', null);
select withdraw_request((select id from r where kind = 'suggestion'));
select pg_temp.expect($$select status = 'withdrawn' from requests where id = (select id from r where kind = 'suggestion')$$, 'member withdraws an open request');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'S', true);
insert into r select 'records', submit_request('records', 'Missing attendance', null);
select pg_temp.expect_error(format($$select decide_request(%s, true)$$, (select id from r where kind = 'records')), 'staff decide their own request');
commit;

-- Leaving the unit removes staff posts --------------------------------------
update profiles set status = 'discharged' where id = :'S';
select pg_temp.expect(format($$select count(*) = 0 from staff_assignments where member_id = %L$$, :'S'), 'discharged members leave their staff posts');

update slots set member_id = null where member_id = :'M1';
delete from promotions where member_id = :'M1';
\echo ALL STAFF TESTS PASSED
