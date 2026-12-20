-- Attendance: taking it, completing ops, and member stats. Run with scripts/test-db.sh.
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

\set B '00000000-0000-0000-0000-00000000000b'
\set G '00000000-0000-0000-0000-0000000000f1'
\set H1 '00000000-0000-0000-0000-0000000000a1'
\set H2 '00000000-0000-0000-0000-0000000000a2'

-- Two members who joined 100 days ago; H2 was on leave 12-8 days ago
insert into auth.users (id, raw_user_meta_data) values
  (:'H1', '{"provider_id":"61","full_name":"hound1"}'),
  (:'H2', '{"provider_id":"62","full_name":"hound2"}');
update profiles set tier = 'member', joined_at = now() - interval '100 days' where id in (:'H1', :'H2');
insert into leaves (member_id, starts_on, ends_on) values (:'H2', current_date - 12, current_date - 8);

-- Four past ops (80, 20, 10 and 2 days ago), a draft (n = 5) and a future op (n = 6)
create temp table ops (n int, id bigint);
grant all on ops to authenticated;
insert into operations (name, starts_at, status) values
  ('Att 1', now() - interval '80 days', 'published'), ('Att 2', now() - interval '20 days', 'published'),
  ('Att 3', now() - interval '10 days', 'published'), ('Att 4', now() - interval '2 days', 'published'),
  ('Att future', now() + interval '2 days', 'published'), ('Att draft', now() - interval '1 day', 'draft');
insert into ops select row_number() over (order by starts_at), id from operations where name like 'Att %' order by starts_at;
-- H1 slotted in every op; H2 only in ops 2 and 4
insert into op_slots (op_id, unit_label, role_id, sort_order, member_id)
  select o.id, 'Test', (select id from roles where code = 'RFL'), 1, :'H1' from ops o where o.n <= 4;
insert into op_slots (op_id, unit_label, role_id, sort_order, member_id)
  select o.id, 'Test', (select id from roles where code = 'RFL'), 2, :'H2' from ops o where o.n in (2, 4);

-- Members cannot take attendance
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'H1', true);
select pg_temp.expect_error(format($$select record_attendance((select id from ops where n = 1), %L, 'present')$$, :'H1'), 'member records own attendance');
select pg_temp.expect_error($$select mark_remaining_present((select id from ops where n = 1))$$, 'member marks all present');
select pg_temp.expect_error($$insert into attendance (op_id, member_id, state) values ((select id from ops where n = 1), auth.uid(), 'present')$$, 'member writes attendance directly');
commit;

-- Leader takes attendance
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error(format($$select record_attendance((select id from ops where n = 6), %L, 'present')$$, :'H1'), 'attendance before the op starts');
select pg_temp.expect_error(format($$select record_attendance((select id from ops where n = 5), %L, 'present')$$, :'H1'), 'attendance for a draft');
select pg_temp.expect_error(format($$select record_attendance((select id from ops where n = 1), %L, 'present')$$, :'G'), 'attendance for a guest');
select pg_temp.expect_error($$select complete_attendance((select id from ops where n = 1))$$, 'complete with slotted members unmarked');
select pg_temp.expect('select mark_remaining_present((select id from ops where n = 1)) = 1', 'mark remaining present fills the slotted member');
select complete_attendance((select id from ops where n = 1));
select pg_temp.expect($$select status = 'completed' from operations where id = (select id from ops where n = 1)$$, 'completing attendance completes the op');
select record_attendance((select id from ops where n = 2), :'H1', 'absent');
select record_attendance((select id from ops where n = 2), :'H2', 'late');
select record_attendance((select id from ops where n = 2), :'H2', 'present');
select pg_temp.expect(format($$select state = 'present' and recorded_by = %L from attendance where op_id = (select id from ops where n = 2) and member_id = %L$$, :'B', :'H2'), 'changing a mark overwrites it');
select complete_attendance((select id from ops where n = 2));
select record_attendance((select id from ops where n = 3), :'H1', 'late');
select complete_attendance((select id from ops where n = 3));
select mark_remaining_present((select id from ops where n = 4));
select complete_attendance((select id from ops where n = 4));
select pg_temp.expect_error($$select complete_attendance((select id from ops where n = 4))$$, 'complete twice');
-- Walk-in on a completed op, then removed again
select record_attendance((select id from ops where n = 3), :'H2', 'present');
select record_attendance((select id from ops where n = 3), :'H2', null);
select pg_temp.expect(format('select count(*) = 0 from attendance where op_id = (select id from ops where n = 3) and member_id = %L', :'H2'), 'walk-in removed');
commit;

-- Stats. H1: present 80d, absent 20d, late 10d, present 2d.
-- H2: missed 80d, present 20d, on leave 10d (excused), present 2d.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'H1', true);
select pg_temp.expect(format('select attended_30 = 2 and counted_30 = 3 and attended_90 = 3 and counted_90 = 4 and attended_total = 3 and streak = 2 from attendance_stats(%L)', :'H1'), 'H1 stats: 2/3 in 30 days, 3/4 in 90, streak 2');
select pg_temp.expect(format('select last_attended_at > now() - interval ''3 days'' from attendance_stats(%L)', :'H1'), 'H1 last attended 2 days ago');
select pg_temp.expect_error(format('select * from attendance_stats(%L)', :'H2'), 'member reads someone else''s stats');
select pg_temp.expect_error('select * from attendance_stats()', 'member reads everyone''s stats');
select pg_temp.expect('select count(*) = 4 from attendance where member_id = auth.uid()', 'member reads own attendance');
select pg_temp.expect(format('select count(*) = 0 from attendance where member_id = %L', :'H2'), 'member cannot read others'' attendance');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect(format('select attended_30 = 2 and counted_30 = 2 and attended_90 = 2 and counted_90 = 3 and streak = 2 from attendance_stats(%L)', :'H2'), 'H2 stats: leave counts as excused, missed op counts against');
select pg_temp.expect(format('select count(*) filter (where member_id in (%L, %L)) = 2 from attendance_stats()', :'H1', :'H2'), 'leader overview lists members');
select pg_temp.expect(format('select count(*) = 0 from attendance_stats() where member_id = %L', :'G'), 'overview leaves out guests');
commit;
\echo ALL ATTENDANCE TESTS PASSED
