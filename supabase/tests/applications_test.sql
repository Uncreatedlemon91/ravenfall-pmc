-- Recruitment pipeline tests: run with scripts/test-db.sh after rls_test.sql.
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

insert into auth.users (id, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1', '{"provider_id":"11","full_name":"guest2"}'),
 ('00000000-0000-0000-0000-0000000000f2', '{"provider_id":"12","full_name":"guest3"}');

-- Leader cannot decide
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',true);
select pg_temp.expect_error($$select approve_application((select id from applications where status='pending' limit 1))$$, 'leader approves');
commit;

-- Admin approves guest (e) → Recruit member with callsign from IGN
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',true);
select approve_application((select id from applications where applicant_id='00000000-0000-0000-0000-00000000000e'), 'Welcome aboard');
select pg_temp.expect_error($$select approve_application((select id from applications where applicant_id='00000000-0000-0000-0000-00000000000e'))$$, 'approve twice');
select pg_temp.expect($$select count(*)=1 from audit_log where action='application.approve'$$, 'approval audited');
commit;
select pg_temp.expect($$select tier='member' and callsign='Guest' and joined_at is not null
  and rank_id=(select id from ranks where code='RCT') from profiles where id='00000000-0000-0000-0000-00000000000e'$$, 'approved applicant is RCT member');

-- The new member cannot apply again
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000e',true);
select pg_temp.expect_error($$insert into applications (answers, is_adult) values ('{}', true)$$, 'member re-applies');
select pg_temp.expect($$select review_note='Welcome aboard' from applications where applicant_id=auth.uid()$$, 'applicant reads review note');
commit;

-- guest2 applies; someone else cannot withdraw it; guest2 can
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',true);
insert into applications (answers, is_adult) values ('{"ign":"G2"}', true);
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',true);
select pg_temp.expect_error($$select withdraw_application((select max(id) from applications))$$, 'withdraw someone else''s application');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',true);
select withdraw_application((select id from applications where applicant_id=auth.uid() and status='pending'));
select pg_temp.expect($$select status='withdrawn' from applications where applicant_id=auth.uid()$$, 'applicant withdraws own');
commit;

-- guest3 applies, is denied with a note, and may apply again
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',true);
insert into applications (answers, is_adult) values ('{"ign":"G3"}', true);
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',true);
select deny_application((select id from applications where applicant_id='00000000-0000-0000-0000-0000000000f2'), 'Re-apply when you have a mic');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',true);
select pg_temp.expect($$select tier='guest' from profiles where id=auth.uid()$$, 'denied applicant stays guest');
select pg_temp.expect($$select review_note like 'Re-apply%' from applications where applicant_id=auth.uid()$$, 'denied applicant reads note');
insert into applications (answers, is_adult) values ('{"ign":"G3"}', true);
select pg_temp.expect($$select count(*)=2 from applications where applicant_id=auth.uid()$$, 'denied applicant can re-apply');
commit;
\echo ALL APPLICATION TESTS PASSED
