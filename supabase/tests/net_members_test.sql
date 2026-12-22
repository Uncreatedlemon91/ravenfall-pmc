-- The Net for new members: the Platoon and Recruit nets, welcomes, mentor
-- chats and push subscriptions.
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
\set N1 '00000000-0000-0000-0000-0000000001d1'
\set N2 '00000000-0000-0000-0000-0000000001d2'
\set N3 '00000000-0000-0000-0000-0000000001d3'

insert into auth.users (id, raw_user_meta_data) values
  (:'N1', '{"provider_id":"901","full_name":"newbie"}'),
  (:'N2', '{"provider_id":"902","full_name":"veteran"}'),
  (:'N3', '{"provider_id":"903","full_name":"applicant"}');
update profiles set status = 'active', tier = 'admin', callsign = 'Boss' where id = :'A';
update profiles set status = 'active', tier = 'leader', callsign = 'Sarge' where id = :'B';
update profiles set status = 'active', tier = 'member', callsign = 'Vet', rank_id = (select id from ranks where code = 'PVT') where id = :'N2';
delete from member_notices;

create function pg_temp.reads(who uuid, ch bigint) returns boolean language plpgsql as $f$
declare ok boolean;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  select exists (select 1 from comms_channels where id = ch) into ok;
  reset role;
  return ok;
end $f$;
create temp table t (platoon bigint, recruits bigint, chat bigint);
grant all on t to authenticated;
insert into t (platoon, recruits) values ((select id from comms_channels where kind = 'platoon'), (select id from comms_channels where kind = 'recruits'));

-- The Platoon and Recruit nets ----------------------------------------------------
select pg_temp.expect($$select count(*) = 1 from comms_messages where channel_id = (select platoon from t) and system and pinned$$, 'the Platoon Net opens with a pinned welcome');
select pg_temp.expect($$select count(*) = 1 from comms_messages where channel_id = (select recruits from t) and system and pinned$$, 'so does the Recruit Net');

-- Joining: a welcome on the Platoon Net.
update profiles set tier = 'member', status = 'active', callsign = 'Newbie', rank_id = (select id from ranks where code = 'RCT') where id = :'N1';
select pg_temp.expect($$select exists (select 1 from comms_messages where channel_id = (select platoon from t) and system and body = 'RCT Newbie just joined Ravenfall. Say hello!')$$, 'joining posts a welcome on the Platoon Net');

begin;
select pg_temp.expect(format($$select pg_temp.reads(%L, (select platoon from t))$$, :'N1'), 'every member is on the Platoon Net');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select platoon from t))$$, :'N3'), 'guests are not');
select pg_temp.expect(format($$select pg_temp.reads(%L, (select recruits from t))$$, :'N1'), 'recruits are on the Recruit Net');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select recruits from t))$$, :'N2'), 'other members are not');
select pg_temp.expect(format($$select pg_temp.reads(%L, (select recruits from t))$$, :'B'), 'leaders are');
commit;

-- Mentor chats ---------------------------------------------------------------------
update profiles set mentor_id = :'N2' where id = :'N1';
update t set chat = (select id from comms_channels where kind = 'mentor' and member_id = :'N1');
select pg_temp.expect($$select chat is not null from t$$, 'pairing a mentor opens a mentor chat');
select pg_temp.expect($$select body like 'PVT Vet is Newbie''s mentor.%' from comms_messages where channel_id = (select chat from t) and system$$, 'which says who the mentor is');
begin;
select pg_temp.expect(format($$select pg_temp.reads(%L, (select chat from t)) and pg_temp.reads(%L, (select chat from t))$$, :'N1', :'N2'), 'the recruit and the mentor read it');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select chat from t))$$, :'A'), 'nobody else does, not even admins');
select pg_temp.expect(format($$select pg_temp.reads(%L, (select recruits from t))$$, :'N2'), 'a recruit''s mentor is on the Recruit Net');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N1', true);
select pg_temp.expect($$select name = 'Mentor · PVT Vet' from public.my_channels() where kind = 'mentor'$$, 'the recruit sees the chat named for the mentor');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N2', true);
select pg_temp.expect($$select name = 'Mentee · RCT Newbie' from public.my_channels() where kind = 'mentor'$$, 'the mentor sees it named for the recruit');
commit;

-- Messages there go to the other person's inbox, once until read.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N1', true);
select public.post_message((select chat from t), 'Hi, when is the next training?');
select public.post_message((select chat from t), 'Also, which kit for a rifleman?');
commit;
select pg_temp.expect(format($$select count(*) = 1 and bool_and(detail->>'from' = 'Newbie' and not (detail->>'mentor')::boolean) from member_notices where kind = 'direct' and member_id = %L$$, :'N2'), 'the mentor gets one notice for a run of messages');
update member_notices set read_at = now() where kind = 'direct';
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N1', true);
select public.post_message((select chat from t), 'Never mind, found it @Vet');
commit;
select pg_temp.expect(format($$select count(*) = 2 and count(*) filter (where kind = 'mention') = 0 from member_notices where kind in ('direct', 'mention') and member_id = %L$$, :'N2'), 'after reading, the next message notifies again (and is not also a mention)');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N2', true);
select public.post_message((select chat from t), 'Thursday 1900. Rifleman kit is in the handbook.');
commit;
select pg_temp.expect(format($$select count(*) = 1 and bool_and((detail->>'mentor')::boolean) from member_notices where kind = 'direct' and member_id = %L$$, :'N1'), 'the recruit is told when the mentor answers');

-- A new mentor takes over the same chat; no mentor closes it.
update profiles set mentor_id = :'B' where id = :'N1';
select pg_temp.expect($$select count(*) = 1 from comms_channels where kind = 'mentor' and member_id = '00000000-0000-0000-0000-0000000001d1'$$, 'a new mentor keeps the same chat');
begin;
select pg_temp.expect(format($$select pg_temp.reads(%L, (select chat from t)) and not pg_temp.reads(%L, (select chat from t))$$, :'B', :'N2'), 'the new mentor reads it, the old one no longer does');
commit;
select pg_temp.expect($$select exists (select 1 from comms_messages where channel_id = (select chat from t) and system and body like '%has taken over as mentor%')$$, 'the handover is noted in the chat');
update profiles set mentor_id = null where id = :'N1';
select pg_temp.expect($$select archived_at is not null from comms_channels where id = (select chat from t)$$, 'removing the mentor closes the chat');
update profiles set mentor_id = :'B' where id = :'N1';
select pg_temp.expect($$select archived_at is null from comms_channels where id = (select chat from t)$$, 'and a new mentor reopens it');

-- System messages ------------------------------------------------------------------------
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.edit_message((select id from comms_messages where channel_id = (select platoon from t) and pinned), 'hacked')$$, :'A'), 'editing a system message');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.delete_message((select id from comms_messages where channel_id = (select platoon from t) and pinned))$$, :'N1'), 'members removing a system message');

-- Push subscriptions -----------------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N1', true);
select public.save_push_subscription('https://push.example.com/abc', 'key', 'auth');
select public.save_push_subscription('https://push.example.com/abc', 'key2', 'auth2');
commit;
select pg_temp.expect(format($$select count(*) = 1 and bool_and(p256dh = 'key2') from push_subscriptions where member_id = %L$$, :'N1'), 'saving the same browser again updates it');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select * from push_subscriptions$$, :'N1'), 'reading subscriptions directly');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.save_push_subscription('http://insecure.example.com/x', 'k', 'a')$$, :'N1'), 'a non-https endpoint');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.save_push_subscription('https://push.example.com/g', 'k', 'a')$$, :'N3'), 'guests subscribing');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select * from public.claim_push_notices()$$, :'N1'), 'members claiming notices to push');
select pg_temp.expect($$select count(*) >= 1 from public.claim_push_notices()$$, 'the server claims unread mentor messages to push');
select pg_temp.expect($$select count(*) = 0 from public.claim_push_notices()$$, 'each only once');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N1', true);
select public.delete_push_subscription('https://push.example.com/abc');
commit;
select pg_temp.expect($$select count(*) = 0 from push_subscriptions$$, 'turning alerts off removes the browser');

update profiles set mentor_id = null where mentor_id is not null and id = :'N1';
select 'ALL NET MEMBER TESTS PASSED';
