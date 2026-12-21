-- Engagement: mentors, training, service awards, commendations, feedback,
-- media, availability, handbook quizzes and the activity feed.
-- Run with scripts/test-db.sh (after the other suites, whose users it reuses).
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
\set E '00000000-0000-0000-0000-0000000000c3'
\set K1 '00000000-0000-0000-0000-0000000000c1'
\set K2 '00000000-0000-0000-0000-0000000000c2'

insert into auth.users (id, raw_user_meta_data) values
  (:'K1', '{"provider_id":"71","full_name":"kite1"}'),
  (:'K2', '{"provider_id":"72","full_name":"kite2"}'),
  (:'E', '{"provider_id":"73","full_name":"guest3"}');
update profiles set tier = 'member', joined_at = now() - interval '200 days' where id in (:'K1', :'K2');

-- Mentors -------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect_error(format($$update profiles set mentor_id = %L where id = auth.uid()$$, :'B'), 'member picks own mentor');
select pg_temp.expect_error(format($$select set_mentor(%L, %L)$$, :'K2', :'B'), 'member assigns a mentor');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error(format($$select set_mentor(%L, %L)$$, :'K1', :'K2'), 'mentor who is not a leader');
select set_mentor(:'K1', :'B');
select pg_temp.expect(format($$select mentor_id = %L from profiles where id = %L$$, :'B', :'K1'), 'leader assigns a mentor');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
update profiles set bio = 'Rifleman, EU evenings' where id = auth.uid();
select pg_temp.expect($$select bio = 'Rifleman, EU evenings' from profiles where id = auth.uid()$$, 'mentored member still edits own bio');
commit;

-- Training: create, claim a trainee seat, complete; the qual is proposed ----
create temp table t (id bigint);
grant all on t to authenticated;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect_error($$select create_training('Medic course', now() + interval '1 day', 90::smallint, (select id from qualifications where code = 'MED'), 4)$$, 'member schedules training');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect_error($$select create_training('Medic course', now() + interval '1 day', 90::smallint, null, 0)$$, 'training with no seats');
insert into t select create_training('Medic course', now() + interval '1 day', 90::smallint, (select id from qualifications where code = 'MED'), 4);
select pg_temp.expect($$select count(*) = 5 from op_slots where op_id = (select id from t)$$, 'training has an instructor and four trainee seats');
select pg_temp.expect($$select kind = 'training' and status = 'draft' from operations where id = (select id from t)$$, 'training starts as a draft');
select set_op_status((select id from t), 'published');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select claim_op_slot((select id from op_slots where op_id = (select id from t) and title = 'Trainee' order by sort_order limit 1));
select pg_temp.expect($$select count(*) = 1 from op_slots where op_id = (select id from t) and member_id = auth.uid()$$, 'member with no quals claims a trainee seat');
commit;
-- Move the course into the past so attendance can be taken.
update operations set starts_at = now() - interval '2 hours', signup_cutoff = now() - interval '3 hours' where id = (select id from t);
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select record_attendance((select id from t), :'K1', 'present');
select complete_attendance((select id from t));
select pg_temp.expect(format($$select status = 'proposed' from member_quals where member_id = %L and qualification_id = (select id from qualifications where code = 'MED')$$, :'K1'), 'completing training proposes the qualification');
commit;
select pg_temp.expect(format($$select attended_total = 0 from attendance_stats_unchecked(%L)$$, :'K1'), 'training does not count towards attendance');

-- Service awards ------------------------------------------------------------
select propose_due_awards();
select pg_temp.expect(format($$select count(distinct ma.member_id) = 2 from member_awards ma join awards a on a.id = ma.award_id where ma.member_id in (%L, %L) and a.name = 'Six Months'' Service' and ma.status = 'proposed'$$, :'K1', :'K2'), 'six-month service awards proposed for long-serving members');
select pg_temp.expect(format($$select count(*) = 1 from member_awards ma join awards a on a.id = ma.award_id where ma.member_id = %L and a.name = 'Six Months'' Service' and ma.status = 'proposed'$$, :'K1'), 'six months'' service proposed once');
select pg_temp.expect($$select propose_due_awards() = 0$$, 'awards are not proposed twice');
select pg_temp.expect(format($$select count(*) = 0 from member_awards ma join awards a on a.id = ma.award_id where ma.member_id = %L and a.name = 'One Year''s Service'$$, :'K1'), 'one year not yet due');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect_error($$select propose_due_awards()$$, 'members cannot run the award job');
commit;

-- A completed operation both attended -------------------------------------
create temp table o (id bigint);
grant all on o to authenticated;
with x as (insert into operations (name, starts_at, status) values ('Kite op', now() - interval '1 day', 'published') returning id)
insert into o select id from x;
insert into op_slots (op_id, unit_label, role_id, sort_order, member_id)
  select (select id from o), 'Test', (select id from roles where code = 'RFL'), n, m
    from (values (1, :'K1'::uuid), (2, :'K2'::uuid)) v(n, m);
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select mark_remaining_present((select id from o));
commit;

-- Commendations ---------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect_error(format($$select commend((select id from o), %L, 'Great suppression')$$, :'K2'), 'commend before the op is completed');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select complete_attendance((select id from o));
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect_error($$select commend((select id from o), auth.uid(), 'I was great')$$, 'commend yourself');
select pg_temp.expect($$select count(*) = 2 from op_attendees((select id from o))$$, 'members see who attended');
select pg_temp.expect_error(format($$select commend((select id from o), %L, 'Good calls')$$, :'B'), 'commend someone who was not there');
select pg_temp.expect_error(format($$insert into commendations (op_id, to_id, note) values ((select id from o), %L, 'direct insert')$$, :'K2'), 'commendation written directly');
select commend((select id from o), :'K2', 'Great suppression on the ridge');
select commend((select id from o), :'K2', 'Great suppression on the ridge, twice');
select pg_temp.expect($$select count(*) = 1 from commendations where op_id = (select id from o) and from_id = auth.uid()$$, 'one commendation per member per op');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'E', true);
select pg_temp.expect_error($$select commend((select id from o), '00000000-0000-0000-0000-0000000000c2', 'nice')$$, 'guest commends');
select pg_temp.expect($$select count(*) = 0 from commendations$$, 'guests cannot read commendations');
select pg_temp.expect($$select count(*) = 0 from op_attendees((select id from o))$$, 'guests do not see attendees');
commit;

-- Feedback ------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
insert into op_feedback (op_id, rating, comment) values ((select id from o), 4, 'Good pace');
select pg_temp.expect_error($$insert into op_feedback (op_id, rating) values ((select id from o), 9)$$, 'rating out of range');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select pg_temp.expect_error($$insert into op_feedback (op_id, rating) values ((select id from o), 5)$$, 'feedback from someone who was not there');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K2', true);
select pg_temp.expect($$select count(*) = 0 from op_feedback$$, 'members cannot read others'' feedback');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect($$select count(*) = 1 from op_feedback$$, 'leaders read feedback');
commit;

-- Comments and reports ------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
insert into op_comments (op_id, body) values ((select id from o), 'GG all');
select pg_temp.expect_error($$insert into op_reports (op_id, summary) values ((select id from o), 'A member writes the AAR')$$, 'member writes the report');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
insert into op_reports (op_id, summary) values ((select id from o), 'Took the ridge, held it for two rounds.');
commit;

-- Media ---------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
insert into media (kind, url, caption, op_id) values ('youtube', 'dQw4w9WgXcQ', 'Ridge push', (select id from o));
select pg_temp.expect_error($$insert into media (kind, url, status) values ('youtube', 'abc', 'approved')$$, 'member self-approves media');
update media set status = 'approved' where caption = 'Ridge push';
select pg_temp.expect($$select status = 'proposed' from media where caption = 'Ridge push'$$, 'member cannot approve own media');
commit;
begin; set local role anon;
select pg_temp.expect($$select count(*) = 0 from media where caption = 'Ridge push'$$, 'visitors do not see unapproved media');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
update media set status = 'approved' where caption = 'Ridge push';
commit;
begin; set local role anon;
select pg_temp.expect($$select count(*) = 1 from media where caption = 'Ridge push'$$, 'visitors see approved media');
commit;

-- Availability --------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
insert into availability (hours) values ('{18,19,20,42,43}');
select pg_temp.expect_error($$update availability set hours = '{200}' where member_id = auth.uid()$$, 'hour outside the week');
select pg_temp.expect($$select count(*) = 0 from availability_heatmap()$$, 'members do not see the heatmap');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K2', true);
select pg_temp.expect($$select count(*) = 0 from availability$$, 'members cannot read others'' availability');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select pg_temp.expect($$select members >= 1 from availability_heatmap() where hour = 19$$, 'leaders see who is free');
commit;

-- Handbook and quizzes ------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect($$select count(*) >= 2 from articles where required$$, 'members read the handbook');
select pg_temp.expect_error($$select answer from quiz_questions limit 1$$, 'members read quiz answers');
select pg_temp.expect($$select count(*) = 0 from quiz_for_editing((select id from articles where slug = 'your-first-operation'))$$, 'members get no answers from the editor function');
update articles set title = 'Hacked' where slug = 'code-of-conduct';
select pg_temp.expect($$select title = 'Code of conduct' from articles where slug = 'code-of-conduct'$$, 'members cannot edit articles');
select pg_temp.expect($$select not passed from submit_quiz((select id from articles where slug = 'your-first-operation'), '{0,0,0}')$$, 'wrong answers fail');
select pg_temp.expect($$select passed and score = 3 from submit_quiz((select id from articles where slug = 'your-first-operation'), '{1,1,1}')$$, 'right answers pass');
select pg_temp.expect($$select count(*) = 1 from article_reads where member_id = auth.uid()$$, 'taking the quiz marks the article read');
select submit_quiz((select id from articles where slug = 'your-first-operation'), '{1,1,1}');
select pg_temp.expect_error($$select submit_quiz((select id from articles where slug = 'your-first-operation'), '{1,1,1}')$$, 'fourth try within ten minutes');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'E', true);
select pg_temp.expect($$select count(*) = 0 from articles$$, 'guests cannot read the handbook');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select pg_temp.expect($$select count(*) = 3 from quiz_for_editing((select id from articles where slug = 'your-first-operation'))$$, 'admins see the quiz with answers');
update articles set qualification_id = (select id from qualifications where code = 'RASP') where slug = 'code-of-conduct';
insert into quiz_questions (article_id, prompt, options, answer) values ((select id from articles where slug = 'code-of-conduct'), 'Debrief the mistake or the person?', '{the mistake,the person}', 0);
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K2', true);
select submit_quiz((select id from articles where slug = 'code-of-conduct'), '{0}');
select pg_temp.expect($$select status = 'proposed' from member_quals where member_id = auth.uid() and qualification_id = (select id from qualifications where code = 'RASP')$$, 'passing a linked quiz proposes the qualification');
commit;

-- Squads and the activity feed ---------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'K1', true);
select pg_temp.expect($$select count(*) = 1 from squad_summary((select id from units where kind = 'squad' order by sort_order limit 1))$$, 'members see a squad summary');
select pg_temp.expect($$select count(*) >= 1 from activity_feed(50) where kind = 'commendation'$$, 'members see commendations in the feed');
commit;
begin; set local role anon;
select pg_temp.expect($$select count(*) = 0 from activity_feed(50) where kind = 'commendation'$$, 'visitors do not see commendations');
select pg_temp.expect($$select count(*) >= 1 from activity_feed(50) where kind = 'op'$$, 'visitors see completed ops');
select pg_temp.expect_error($$select * from notification_log$$, 'visitors read the notification log');
commit;

-- Op covers ---------------------------------------------------------------------
select pg_temp.expect_error($$update operations set cover_image = '../secret.png' where id = (select id from o)$$, 'cover must be a wallpaper file name');
update operations set cover_image = 'sunset-2.webp' where id = (select id from o);
select pg_temp.expect($$select cover_image = 'sunset-2.webp' from public_ops where id = (select id from o)$$, 'public schedule shows the cover');

\echo ALL ENGAGEMENT TESTS PASSED
