-- Permission tests: run with scripts/test-db.sh. Each PASS line is one rule.
\set ON_ERROR_STOP 1
-- Users (trigger creates guest profiles from Discord metadata)
insert into auth.users (id, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a', '{"provider_id":"1","full_name":"admin","custom_claims":{"global_name":"Admin Raven"}}'),
 ('00000000-0000-0000-0000-00000000000b', '{"provider_id":"2","full_name":"leader"}'),
 ('00000000-0000-0000-0000-00000000000c', '{"provider_id":"3","full_name":"member"}'),
 ('00000000-0000-0000-0000-00000000000d', '{"provider_id":"4","full_name":"member2"}'),
 ('00000000-0000-0000-0000-00000000000e', '{"provider_id":"5","full_name":"guest"}');
update profiles set tier='admin'  where discord_id='1';
update profiles set tier='leader' where discord_id='2';
update profiles set tier='member', rank_id=(select id from ranks where code='RCT') where discord_id in ('3','4');
select discord_name, tier from profiles order by discord_id;

create function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $f$
begin
  begin execute sql; exception when others then raise notice 'PASS (blocked) %: %', label, sqlerrm; return; end;
  raise exception 'FAIL % : statement was allowed', label;
end $f$;
create function pg_temp.expect_count(sql text, n int, label text) returns void language plpgsql as $f$
declare c int;
begin execute 'select count(*) from (' || sql || ') x' into c;
  if c <> n then raise exception 'FAIL %: expected % rows, got %', label, n, c; end if;
  raise notice 'PASS %: % rows', label, c;
end $f$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Anonymous visitor
begin; set local role anon;
select pg_temp.expect_count('select * from profiles', 0, 'anon cannot read profiles');
select pg_temp.expect_count('select * from public_roster', 4, 'anon sees non-guest roster');
select pg_temp.expect_count('select * from slots', 22, 'anon sees ORBAT slots');
select pg_temp.expect_count('select * from notes', 0, 'anon no notes');
commit;

-- Guest (signed in, not a member)
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000e',true);
select pg_temp.expect_count('select * from profiles', 1, 'guest reads only self');
select pg_temp.expect_error($$update profiles set tier='admin' where id=auth.uid()$$, 'guest self-promote');
select pg_temp.expect_error($$insert into applications (answers, is_adult) values ('{}', false)$$, 'under-18 application');
insert into applications (answers, is_adult) values ('{"ign":"Guest"}', true);
select pg_temp.expect_error($$insert into applications (answers, is_adult) values ('{}', true)$$, 'second pending application');
select pg_temp.expect_error($$insert into applications (answers, is_adult, status) values ('{}', true, 'approved')$$, 'self-approved application');
commit;

-- Member
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',true);
select pg_temp.expect_count('select * from profiles', 5, 'member reads all profiles');
update profiles set callsign='Hawk' where id=auth.uid();
select pg_temp.expect_error($$update profiles set rank_id=(select id from ranks where code='1LT') where id=auth.uid()$$, 'member self-rank');
select pg_temp.expect_count($$select 1 from (select 1 from profiles where id='00000000-0000-0000-0000-00000000000d') p$$, 1, 'sanity');
do $$ declare n int; begin update profiles set callsign='Pwned' where id='00000000-0000-0000-0000-00000000000d'; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL member edited another profile'; end if; raise notice 'PASS member cannot edit others'; end $$;
select pg_temp.expect_count('select * from applications', 0, 'member cannot read applications');
select pg_temp.expect_error($$insert into slots (unit_id, role_id) values (1,1)$$, 'member edits ORBAT');
commit;

-- Leader: notes, proposals, op creation
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',true);
insert into notes (member_id, body) values ('00000000-0000-0000-0000-00000000000c', 'Late to op');
select pg_temp.expect_error($$insert into notes (member_id, body) values ('00000000-0000-0000-0000-00000000000b', 'x')$$, 'leader note about self');
select pg_temp.expect_error($$insert into member_quals (member_id, qualification_id, status, proposed_by) values ('00000000-0000-0000-0000-00000000000c', (select id from qualifications where code='MED'), 'approved', auth.uid())$$, 'leader self-approves qual');
insert into member_quals (member_id, qualification_id, proposed_by) values ('00000000-0000-0000-0000-00000000000c', (select id from qualifications where code='MED'), auth.uid());
insert into operations (name, starts_at, status) values ('Op Black Wing', now() + interval '3 days', 'published');
insert into op_slots (op_id, unit_label, role_id, sort_order)
  select (select max(id) from operations), u.name, s.role_id, s.sort_order from slots s join units u on u.id = s.unit_id;
insert into operations (name, starts_at, status) values ('Op Draft', now() + interval '9 days', 'draft');
insert into application_comments (application_id, body) values ((select max(id) from applications), 'Good comms on interview');
select pg_temp.expect_count('select * from applications', 1, 'leader reads applications');
commit;

-- Member: notes hidden, drafts hidden, quals gate slots
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',true);
select pg_temp.expect_count('select * from notes', 0, 'member cannot see notes about self');
select pg_temp.expect_count('select * from operations', 1, 'member sees published op, not draft');
select pg_temp.expect_count($$select * from member_quals where status='proposed'$$, 1, 'member sees own proposed qual');
select pg_temp.expect_error($$select claim_op_slot((select id from op_slots where role_id=(select id from roles where code='MED') limit 1))$$, 'claim MED slot without MED qual');
select claim_op_slot((select id from op_slots where role_id=(select id from roles where code='RFL') limit 1));
do $$ declare n int; begin update op_slots set member_id=auth.uid() where member_id is null; get diagnostics n=row_count;
  if n<>0 then raise exception 'FAIL member wrote op_slots directly'; end if; raise notice 'PASS member cannot write op_slots directly'; end $$;
commit;

-- Member2 cannot see member's proposed (unapproved) qual
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',true);
select pg_temp.expect_count('select * from member_quals', 0, 'member2 cannot see others proposals');
select pg_temp.expect_error($$select claim_op_slot((select id from op_slots where member_id is not null limit 1))$$, 'claim a taken slot');
commit;

-- Admin approves MED; member can now claim MED and leaves RFL
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',true);
update member_quals set status='approved', approved_by=auth.uid(), awarded_at=now();
select pg_temp.expect_count('select * from notes', 1, 'admin reads notes');
select pg_temp.expect_count('select * from application_comments', 1, 'admin reads application comments');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',true);
select claim_op_slot((select id from op_slots where role_id=(select id from roles where code='MED') limit 1));
select pg_temp.expect_count($$select r.code from op_slots s join roles r on r.id=s.role_id where s.member_id=auth.uid() and r.code='MED'$$, 1, 'member now holds MED slot');
select pg_temp.expect_count($$select * from op_slots where member_id=auth.uid()$$, 1, 'member holds only one slot');
commit;

-- Guest can't claim; guest cannot see comments on own application
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000e',true);
select pg_temp.expect_error($$select claim_op_slot((select min(id) from op_slots))$$, 'guest claims slot');
select pg_temp.expect_count('select * from application_comments', 0, 'applicant cannot see leadership comments');
select pg_temp.expect_count('select * from applications', 1, 'applicant sees own application');
commit;
begin; set local role anon;
select pg_temp.expect_count('select * from public_ops', 1, 'anon sees published op summary');
select pg_temp.expect_error($$select claim_op_slot(1)$$, 'anon claims slot');
commit;
\echo ALL TESTS PASSED
