-- ORBAT assignment, proposals and approvals, member admin. Run with scripts/test-db.sh.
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
create function pg_temp.slot(unit_name text, squad text, role text) returns bigint language sql as $f$
  select s.id from slots s join units u on u.id = s.unit_id join roles r on r.id = s.role_id
   where u.name = unit_name and r.code = role
     and public.squad_of_unit(u.id) = (select id from units where callsign = squad)
   order by s.sort_order limit 1
$f$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'
\set G '00000000-0000-0000-0000-0000000000f1'

-- Leader with no slot manages nothing; admin puts them in 1-1 SL
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error(format('select assign_slot(%s, %L)', pg_temp.slot('Alpha','1-1','AR'), :'C'), 'leader without a slot assigns');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select assign_slot(pg_temp.slot('1-1 Rifle Squad','1-1','SL'), :'B');
select assign_slot(pg_temp.slot('Alpha','1-2','FTL'), :'D');
commit;

-- Leader B (1-1 SL) manages 1-1 only
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select assign_slot(pg_temp.slot('Alpha','1-1','AR'), :'C');
select pg_temp.expect(format('select member_id = %L from slots where id = %s', :'C', pg_temp.slot('Alpha','1-1','AR')), 'leader fills slot in own squad');
select assign_slot(pg_temp.slot('Bravo','1-1','RFL'), :'C');
select pg_temp.expect(format('select count(*) = 1 from slots where member_id = %L', :'C'), 'moving a member frees their old slot');
select pg_temp.expect_error(format('select assign_slot(%s, %L)', pg_temp.slot('Bravo','1-2','AR'), :'C'), 'leader assigns in another squad');
select pg_temp.expect_error(format('select assign_slot(%s, %L)', pg_temp.slot('Bravo','1-1','AR'), :'D'), 'leader pulls member from another squad');
select pg_temp.expect_error(format('select assign_slot(%s, %L)', pg_temp.slot('Bravo','1-1','AR'), :'G'), 'guest assigned to a slot');
-- Proposals
select pg_temp.expect(format('select propose_qual(%L, (select id from qualifications where code=''AR'')) = ''proposed''', :'C'), 'leader proposes qual');
select pg_temp.expect_error(format('select propose_qual(%L, (select id from qualifications where code=''AR''))', :'C'), 'duplicate qual proposal');
select pg_temp.expect_error(format('select propose_qual(%L, (select id from qualifications where code=''SL''))', :'B'), 'leader proposes for self');
select pg_temp.expect_error(format('select decide_proposal(''qual'', (select id from member_quals where member_id=%L and status=''proposed''), true)', :'C'), 'leader approves proposal');
select pg_temp.expect_error(format('insert into member_quals (member_id, qualification_id, status) values (%L, 1, ''approved'')', :'C'), 'leader writes quals directly');
select propose_promotion(:'C', (select id from ranks where code='PVT'));
select pg_temp.expect_error(format('select propose_promotion(%L, (select id from ranks where code=''PFC''))', :'C'), 'second pending promotion');
select pg_temp.expect(format('select propose_award(%L, (select id from awards where name=''Combat Medic Badge''), ''Kept 1-1 alive on Op Black Wing'') = ''proposed''', :'C'), 'leader proposes award');
select pg_temp.expect_error(format('select propose_award(%L, 1::smallint, '''')', :'C'), 'award without citation');
select pg_temp.expect_error(format('select set_member_admin(%L, ''admin'', ''active'')', :'C'), 'leader changes tier');
commit;

-- Member cannot propose; sees own proposed award, not others' pending items
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C', true);
select pg_temp.expect_error(format('select propose_qual(%L, 1::smallint)', :'D'), 'member proposes');
select pg_temp.expect('select count(*) = 1 from member_awards', 'member sees own pending award');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'D', true);
select pg_temp.expect('select count(*) = 0 from member_awards', 'others cannot see pending award');
select pg_temp.expect('select count(*) = 0 from promotions', 'others cannot see pending promotion');
commit;

-- Admin decisions
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select decide_proposal('qual', (select id from member_quals where member_id = :'C' and status = 'proposed'), true);
select decide_proposal('award', (select id from member_awards where member_id = :'C'), true);
select pg_temp.expect_error(format('select decide_proposal(''promotion'', (select id from promotions where member_id=%L and status=''proposed''), true)', :'C'), 'promotion without required qual (RASP)');
select pg_temp.expect(format('select propose_qual(%L, (select id from qualifications where code=''RASP'')) = ''approved''', :'C'), 'admin proposal is approved at once');
select decide_proposal('promotion', (select id from promotions where member_id = :'C' and status = 'proposed'), true);
select pg_temp.expect(format('select r.code = ''PVT'' from profiles p join ranks r on r.id = p.rank_id where p.id = %L', :'C'), 'approved promotion changes rank');
select pg_temp.expect_error(format('select propose_promotion(%L, (select id from ranks where code=''SGT''))', :'C'), 'promotion to SGT without FTL qual');
select pg_temp.expect_error(format('select decide_proposal(''qual'', 999999, true)'), 'decide a missing proposal');
select pg_temp.expect_error(format('select set_member_admin(%L, ''member'', ''active'')', :'A'), 'admin demotes self');
select set_member_admin(:'D', 'member', 'discharged');
select pg_temp.expect(format('select count(*) = 0 from slots where member_id = %L', :'D'), 'discharge frees slot');
select revoke_qual((select id from member_quals where member_id = :'C' and qualification_id = (select id from qualifications where code='AR')));
select pg_temp.expect('select count(*) >= 8 from audit_log where action like ''qual.%'' or action like ''promotion.%'' or action like ''slot.%''', 'decisions audited');
commit;
begin; set local role anon;
select pg_temp.expect(format('select count(*) = 0 from public_roster where id = %L', :'D'), 'discharged member off public roster');
commit;

-- Member edits own profile and logs leave; leaders see the reason, others do not
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C', true);
update profiles set callsign = 'Hawk-2', timezone = 'Europe/London', bio = 'Medic' where id = auth.uid();
insert into leaves (member_id, starts_on, ends_on, reason) values (auth.uid(), current_date + 1, current_date + 14, 'Family');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect(format('select reason = ''Family'' from leaves where member_id = %L', :'C'), 'leader reads leave reason');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', true);
select pg_temp.expect('select count(*) = 0 from leaves', 'member cannot read others'' leave');
commit;
\echo ALL RECORDS TESTS PASSED
