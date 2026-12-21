-- Member tools: op notices, the reserve list as a waitlist, slot swaps,
-- sign-up reminders, calendar feeds, squad notes and availability.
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
create function pg_temp.op_slot(op bigint, role text, nth int) returns bigint language sql as $f$
  select s.id from op_slots s join roles r on r.id = s.role_id
   where s.op_id = op and r.code = role order by s.sort_order offset nth - 1 limit 1
$f$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set M1 '00000000-0000-0000-0000-0000000000b1'
\set M2 '00000000-0000-0000-0000-0000000000b2'
\set M3 '00000000-0000-0000-0000-0000000000b3'
\set M4 '00000000-0000-0000-0000-0000000000b4'

insert into auth.users (id, raw_user_meta_data) values
  (:'M1', '{"provider_id":"601","full_name":"one"}'),
  (:'M2', '{"provider_id":"602","full_name":"two"}'),
  (:'M3', '{"provider_id":"603","full_name":"three"}'),
  (:'M4', '{"provider_id":"604","full_name":"four"}');
update profiles set tier = 'member', status = 'active', rank_id = (select id from ranks where code = 'PVT')
 where id in (:'M1', :'M2', :'M3', :'M4');
-- Only M2 is a medic.
insert into member_quals (member_id, qualification_id, status)
  select :'M2', id, 'approved' from qualifications where code = 'MED';
delete from member_notices;
-- Keep every test op away from the rest: other tests' ops are done by now.
update operations set status = 'completed' where status = 'published';

create temp table t (op bigint);
grant all on t to authenticated, anon;
create temp view inbox as select * from member_notices where read_at is null;
grant select on inbox to authenticated;

-- Publishing ------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
insert into t select create_operation('Op Black Kite', now() + interval '3 days', 120::smallint, 'Foy', 'Warfare', 60);
select set_op_status((select op from t), 'published');
commit;
select pg_temp.expect($$select count(*) >= 4 and bool_and(detail->>'op' = 'Op Black Kite') from inbox where kind = 'op_published'$$, 'publishing tells active members');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'op_published' and member_id = %L$$, :'B'), 'the leader who published is left out');
delete from member_notices;

-- A training op only reaches those who lack its qualification.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
create temp table tr as select create_operation('Medic Course', now() + interval '4 days') op;
commit;
update operations set kind = 'training', qualification_id = (select id from qualifications where code = 'MED') where id = (select op from tr);
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select set_op_status((select op from tr), 'published');
commit;
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'op_published' and member_id = %L$$, :'M1'), 'training reaches members without the qual');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'op_published' and member_id = %L$$, :'M2'), 'training skips members who hold it');
update operations set status = 'completed' where id = (select op from tr);
delete from member_notices;

-- Placed by someone else ---------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select claim_op_slot(pg_temp.op_slot((select op from t), 'RFL', 1));
commit;
select pg_temp.expect($$select count(*) = 0 from inbox where kind = 'op_slot'$$, 'claiming your own slot queues nothing');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select assign_op_slot(pg_temp.op_slot((select op from t), 'MED', 1), :'M2');
commit;
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'op_slot' and member_id = %L and not (detail->>'waitlist')::boolean and detail ? 'unit'$$, :'M2'), 'a leader placing you queues a notice');
delete from member_notices;

-- Changes and the people they reach ---------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M3', true);
select respond_to_op((select op from t), 'reserve');
commit;
update operations set map = 'Carentan' where id = (select op from t);
select pg_temp.expect($$select count(*) = 3 and bool_and(detail->>'map' = 'Carentan' and detail->>'old_map' = 'Foy') from inbox where kind = 'op_changed'$$, 'a new map tells the two slotted and the reserve');
update operations set notes = 'Bring smoke' where id = (select op from t);
select pg_temp.expect($$select count(*) = 3 from inbox where kind = 'op_changed'$$, 'editing notes queues nothing');
delete from member_notices;

-- The reserve list is a waitlist -------------------------------------------------
-- M4 goes reserve after M3, so M3 is first in line.
update op_responses set responded_at = now() - interval '1 hour' where member_id = :'M3';
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M4', true);
select respond_to_op((select op from t), 'reserve');
select pg_temp.expect('select reserve_position((select op from t)) = 2', 'second in line');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M3', true);
select pg_temp.expect('select reserve_position((select op from t)) = 1', 'first in line');
select respond_to_op((select op from t), 'reserve');
select pg_temp.expect('select reserve_position((select op from t)) = 1', 'answering reserve again keeps your place');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select leave_op_slot((select op from t));
commit;
select pg_temp.expect(format($$select member_id = %L from op_slots where id = pg_temp.op_slot((select op from t), 'RFL', 1)$$, :'M3'), 'a freed slot goes to the first on reserve');
select pg_temp.expect(format($$select count(*) = 0 from op_responses where member_id = %L and op_id = (select op from t)$$, :'M3'), 'their reserve answer is cleared');
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'op_slot' and member_id = %L and (detail->>'waitlist')::boolean$$, :'M3'), 'they hear they came off the waitlist');
-- Nobody on reserve holds MED, so a freed medic slot stays open.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select assign_op_slot(pg_temp.op_slot((select op from t), 'MED', 1), null);
commit;
select pg_temp.expect($$select member_id is null from op_slots where id = pg_temp.op_slot((select op from t), 'MED', 1)$$, 'the unqualified on reserve are skipped');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select assign_op_slot(pg_temp.op_slot((select op from t), 'MED', 1), :'M2');
commit;
delete from member_notices;

-- Swaps ------------------------------------------------------------------------------
create temp table sw (id bigint);
grant all on sw to authenticated;
-- M3 (rifleman) cannot take M2's medic slot.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M3', true);
select pg_temp.expect_error(format($$select request_swap((select op from t), %L)$$, :'M2'), 'swap into a slot you are not qualified for');
select pg_temp.expect_error(format($$select request_swap((select op from t), %L)$$, :'M4'), 'swap with someone not slotted');
commit;
-- Put M1 back in as a rifleman, and swap M1 and M3 (both riflemen, different teams).
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select claim_op_slot(pg_temp.op_slot((select op from t), 'RFL', 2));
insert into sw select request_swap((select op from t), :'M3');
commit;
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'swap_request' and member_id = %L and (detail->>'swap_id')::bigint = (select id from sw)$$, :'M3'), 'a swap request reaches them');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M2', true);
select pg_temp.expect_error($$select answer_swap((select id from sw), true)$$, 'answer someone else''s swap');
select pg_temp.expect('select count(*) = 0 from op_swaps', 'others cannot see the swap');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M3', true);
select pg_temp.expect('select count(*) = 1 from op_swaps', 'the member asked can see it');
select answer_swap((select id from sw), true);
commit;
select pg_temp.expect(format($$select member_id = %L from op_slots where id = pg_temp.op_slot((select op from t), 'RFL', 2)$$, :'M3'), 'accepting swaps the slots (theirs)');
select pg_temp.expect(format($$select member_id = %L from op_slots where id = pg_temp.op_slot((select op from t), 'RFL', 1)$$, :'M1'), 'accepting swaps the slots (mine)');
select pg_temp.expect($$select count(*) = 0 from inbox where kind = 'op_slot'$$, 'a swap sends no slot notices');
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'swap_answer' and member_id = %L and (detail->>'accepted')::boolean$$, :'M1'), 'the asker hears it was accepted');
select pg_temp.expect($$select count(*) = 0 from op_responses where op_id = (select op from t) and member_id in (select member_id from op_slots where op_id = (select op from t))$$, 'nobody slotted kept a reserve answer');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M3', true);
select pg_temp.expect_error($$select answer_swap((select id from sw), true)$$, 'answer a swap twice');
-- A declined swap is reported back.
truncate sw; insert into sw select request_swap((select op from t), :'M1');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select answer_swap((select id from sw), false);
commit;
select pg_temp.expect($$select status = 'declined' from op_swaps where id = (select id from sw)$$, 'declining marks the swap');
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'swap_answer' and member_id = %L and not (detail->>'accepted')::boolean$$, :'M3'), 'the asker hears it was declined');
delete from member_notices;

-- Sign-up reminders ---------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect_error('select queue_signup_reminders()', 'members run the reminder job');
commit;
update operations set signup_cutoff = now() + interval '12 hours', starts_at = now() + interval '13 hours' where id = (select op from t);
delete from member_notices;
begin; set local role service_role;
select pg_temp.expect('select queue_signup_reminders() > 0', 'the job queues reminders');
select pg_temp.expect('select queue_signup_reminders() = 0', 'once per op');
commit;
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'op_signup_closing' and member_id in (%L, %L, %L)$$, :'M1', :'M2', :'M3'), 'the slotted get no reminder');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'op_signup_closing' and member_id = %L$$, :'M4'), 'those who answered get no reminder');
select pg_temp.expect($$select count(*) > 0 from inbox i join profiles p on p.id = i.member_id where kind = 'op_signup_closing' and p.tier <> 'guest'$$, 'other active members get one');

-- Cancelling --------------------------------------------------------------------------------
delete from member_notices;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select set_op_status((select op from t), 'cancelled');
commit;
select pg_temp.expect($$select count(*) = 4 from inbox where kind = 'op_cancelled'$$, 'cancelling tells the three slotted and the reserve');

-- Calendar feed ------------------------------------------------------------------------------
create temp table cal (token uuid);
grant all on cal to authenticated, anon;
begin; set local role anon;
select pg_temp.expect_error('select my_calendar_token()', 'visitor gets a calendar token');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
insert into cal select my_calendar_token();
select pg_temp.expect('select my_calendar_token() = (select token from cal)', 'the token is stable');
select pg_temp.expect_error('select count(*) from calendar_feeds', 'read calendar tokens directly');
commit;
begin; set local role anon;
select pg_temp.expect($$select count(*) = 1 and bool_and(status = 'cancelled' and my_slot like '%Rifleman') from calendar_feed((select token from cal)) where id = (select op from t)$$, 'the feed lists the op with my slot');
select pg_temp.expect('select count(*) = 0 from calendar_feed(gen_random_uuid())', 'an unknown token gets nothing');
select pg_temp.expect($$select count(*) = 0 from calendar_feed((select token from cal)) where status = 'draft'$$, 'drafts stay out');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect('select my_calendar_token(true) <> (select token from cal)', 'resetting replaces the token');
commit;
begin; set local role anon;
select pg_temp.expect('select count(*) = 0 from calendar_feed((select token from cal))', 'the old link stops working');
commit;

-- Squads ---------------------------------------------------------------------------------------
create temp table sq (unit smallint);
grant all on sq to authenticated;
insert into sq select id from units where kind = 'squad' order by sort_order, id limit 1;
-- Put M1 in a team of that squad, with availability.
update slots set member_id = :'M1' where id = (
  select s.id from slots s join units u on u.id = s.unit_id where u.parent_id = (select unit from sq) and s.member_id is null order by s.id limit 1);
insert into availability (member_id, hours) values (:'M1', '{10,11,12}')
  on conflict (member_id) do update set hours = excluded.hours;
delete from member_notices;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect_error($$select post_squad_note((select unit from sq), 'Range at 1900')$$, 'a member posts a squad note');
select pg_temp.expect('select count(*) = 168 and sum(members) >= 3 and min(reporting) >= 1 from squad_availability((select unit from sq))', 'members see squad availability counts');
commit;
begin; set local role anon;
select pg_temp.expect_error('select squad_notes from squad_notes', 'visitor reads squad notes');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select post_squad_note((select unit from sq), 'Range at 1900');
commit;
select pg_temp.expect(format($$select count(*) = 1 from inbox where kind = 'squad_note' and member_id = %L and detail->>'body' = 'Range at 1900'$$, :'M1'), 'squad members hear about a note');
select pg_temp.expect(format($$select count(*) = 0 from inbox where kind = 'squad_note' and member_id = %L$$, :'A'), 'the author is left out');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'M1', true);
select pg_temp.expect('select count(*) = 1 from squad_notes', 'members read squad notes');
select pg_temp.expect_error('select delete_squad_note((select max(id) from squad_notes))', 'a member removes a note');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select delete_squad_note((select max(id) from squad_notes));
commit;
select pg_temp.expect('select count(*) = 0 from squad_notes', 'leaders remove notes');

-- Loadouts ---------------------------------------------------------------------------------------
select pg_temp.expect_error($$update roles set loadout = repeat('x', 1001)$$, 'a loadout over 1000 characters');
update roles set loadout = 'Rifle, 6 mags, 2 frags' where code = 'RFL';
select pg_temp.expect($$select loadout is not null from roles where code = 'RFL'$$, 'roles carry a loadout');

do $$ begin raise notice 'ALL MEMBER TOOLS TESTS PASSED'; end $$;
