-- Unit comms: who can read each channel, posting, mentions, editing,
-- removing, pinning, unread counts and archiving.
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
\set C1 '00000000-0000-0000-0000-0000000001c1'
\set C2 '00000000-0000-0000-0000-0000000001c2'
\set C3 '00000000-0000-0000-0000-0000000001c3'
\set CG '00000000-0000-0000-0000-0000000001c4'

insert into auth.users (id, raw_user_meta_data) values
  (:'C1', '{"provider_id":"801","full_name":"squaddie"}'),
  (:'C2', '{"provider_id":"802","full_name":"other"}'),
  (:'C3', '{"provider_id":"803","full_name":"gone"}'),
  (:'CG', '{"provider_id":"804","full_name":"guest"}');
update profiles set tier = 'member', status = 'active', callsign = 'Rook' where id = :'C1';
update profiles set tier = 'member', status = 'active', callsign = 'Moth' where id = :'C2';
update profiles set tier = 'member', status = 'discharged', callsign = 'Ghost' where id = :'C3';
update profiles set status = 'active', tier = 'admin' where id = :'A';
update profiles set status = 'active', tier = 'leader' where id = :'B';
-- Rook and Ghost hold slots in 1-1 Alpha; Moth is in no squad.
update slots set member_id = null where member_id in (:'C1', :'C2', :'C3');
update slots set member_id = :'C1' where id = (select s.id from slots s join units u on u.id = s.unit_id where u.name = 'Alpha' and s.member_id is null and u.parent_id = (select id from units where name = '1-1 Rifle Squad') order by s.id limit 1);
update slots set member_id = :'C3' where id = (select s.id from slots s join units u on u.id = s.unit_id where u.name = 'Alpha' and s.member_id is null and u.parent_id = (select id from units where name = '1-1 Rifle Squad') order by s.id limit 1);
delete from member_notices;

create temp table t (op bigint, squad bigint, leaders bigint, opch bigint, msg bigint);
grant all on t to authenticated;
insert into t (squad, leaders) values (
  (select c.id from comms_channels c join units u on u.id = c.unit_id where u.name = '1-1 Rifle Squad'),
  (select id from comms_channels where kind = 'leaders'));

-- Channels open with squads and ops ------------------------------------------
select pg_temp.expect($$select count(*) = 1 from comms_channels where kind = 'leaders'$$, 'there is one leadership channel');
select pg_temp.expect($$select (select count(*) from comms_channels where kind = 'squad') = (select count(*) from units where kind in ('squad', 'hq'))$$, 'every squad and the HQ element has a channel');
insert into operations (name, starts_at, status) values ('Comms Op', now() + interval '2 days', 'draft');
update t set op = (select id from operations where name = 'Comms Op');
select pg_temp.expect($$select not exists (select 1 from comms_channels where op_id = (select op from t))$$, 'a draft op has no channel');
update operations set status = 'published' where id = (select op from t);
update t set opch = (select id from comms_channels where op_id = (select op from t));
select pg_temp.expect($$select opch is not null from t$$, 'publishing an op opens its channel');

-- Who can read ------------------------------------------------------------------
create function pg_temp.reads(who uuid, ch bigint) returns boolean language plpgsql as $f$
declare ok boolean;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  select exists (select 1 from comms_channels where id = ch) into ok;
  reset role;
  return ok;
end $f$;
begin;
select pg_temp.expect(format($$select pg_temp.reads(%L, (select squad from t))$$, :'C1'), 'a squad member reads the squad channel');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select squad from t))$$, :'C2'), 'a member outside the squad does not');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select squad from t))$$, :'C3'), 'a discharged member does not');
select pg_temp.expect(format($$select pg_temp.reads(%L, (select squad from t))$$, :'A'), 'admins read every squad channel');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select leaders from t))$$, :'C1'), 'members do not read the leadership channel');
select pg_temp.expect(format($$select pg_temp.reads(%L, (select leaders from t))$$, :'B'), 'leaders do');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select opch from t))$$, :'C2'), 'a member not in the op does not read its channel');
select pg_temp.expect(format($$select not pg_temp.reads(%L, (select squad from t))$$, :'CG'), 'guests read nothing');
commit;
-- Signing up (a slot, or the reserve list) lets them in.
insert into op_slots (op_id, unit_label, role_id, member_id) values ((select op from t), '1-1 / Alpha', (select id from roles where code = 'RFL'), :'C2');
begin;
select pg_temp.expect(format($$select pg_temp.reads(%L, (select opch from t))$$, :'C2'), 'a slotted member reads the op channel');
select pg_temp.expect(format($$select pg_temp.reads(%L, (select opch from t))$$, :'B'), 'leaders read every op channel');
commit;

-- Posting and mentions -------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C1', true);
update t set msg = public.post_message((select squad from t), '  Ready for tonight? @moth @Ghost @B, bring smokes  ');
commit;
select pg_temp.expect($$select body = 'Ready for tonight? @moth @Ghost @B, bring smokes' from comms_messages where id = (select msg from t)$$, 'messages are trimmed');
select pg_temp.expect(format($$select count(*) = 0 from member_notices where kind = 'mention' and member_id in (%L, %L)$$, :'C2', :'C3'), 'mentions skip people outside the channel and the discharged');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C2', true);
select public.post_message((select opch from t), 'On my way @rook');
commit;
select pg_temp.expect(format($$select count(*) = 0 from member_notices where kind = 'mention' and member_id = %L$$, :'C1'), 'a mention of someone not in the op channel tells no one');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C1', true);
select public.post_message((select squad from t), 'email me at rook@example.com');
commit;
select pg_temp.expect($$select count(*) = 0 from member_notices where kind = 'mention'$$, 'an @ inside a word is not a mention');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select public.post_message((select opch from t), 'Briefing at 1900. @Moth, you are on point.');
commit;
select pg_temp.expect(format($$select count(*) = 1 and bool_and(detail->>'channel' = 'Comms Op' and detail->>'from' is not null) from member_notices where kind = 'mention' and member_id = %L$$, :'C2'), 'a mention reaches the inbox with the channel and author');
delete from member_notices;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select public.post_message((select squad from t), '@all kit check at 1845');
commit;
select pg_temp.expect(format($$select count(*) = 1 and bool_and((detail->>'all')::boolean) from member_notices where kind = 'mention' and member_id = %L$$, :'C1'), '@all from a leader tells everyone in the channel');
select pg_temp.expect(format($$select count(*) = 0 from member_notices where kind = 'mention' and member_id = %L$$, :'A'), 'not the author');
delete from member_notices;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C2', true);
select public.post_message((select opch from t), '@all where is everyone');
commit;
select pg_temp.expect($$select count(*) = 0 from member_notices where kind = 'mention'$$, '@all from a member tells no one');

select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.post_message(%s, 'hi')$$, :'C2', (select squad from t)), 'posting where you cannot read');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.post_message(%s, '   ')$$, :'C1', (select squad from t)), 'an empty message');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; insert into comms_messages (channel_id, body) values (%s, 'direct')$$, :'C1', (select squad from t)), 'writing to the table directly');

-- Too many too fast.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C1', true);
select public.post_message((select squad from t), 'spam ' || g) from generate_series(1, 8) g;
commit;
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.post_message(%s, 'one more')$$, :'C1', (select squad from t)), 'more than 10 messages in 30 seconds');
delete from comms_messages where body like 'spam %';

-- Unread counts ----------------------------------------------------------------------
create function pg_temp.unread(who uuid, ch bigint) returns integer language plpgsql as $f$
declare n integer;
begin
  perform set_config('request.jwt.claim.sub', who::text, true);
  set local role authenticated;
  select unread into n from public.my_channels() where id = ch;
  reset role;
  return n;
end $f$;
begin;
select pg_temp.expect(format($$select pg_temp.unread(%L, (select squad from t)) = 0$$, :'C1'), 'posting marks the channel read up to your message');
select pg_temp.expect(format($$select pg_temp.unread(%L, (select opch from t)) = 1$$, :'B'), 'messages from others since you last read are unread');
select pg_temp.expect(format($$select pg_temp.unread(%L, (select leaders from t)) is null$$, :'C1'), 'the channel list leaves out channels you cannot read');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'B', true);
select public.mark_channel_read((select opch from t), (select max(id) from comms_messages where channel_id = (select opch from t)));
select public.mark_channel_read((select opch from t), 1);
commit;
begin;
select pg_temp.expect(format($$select pg_temp.unread(%L, (select opch from t)) = 0$$, :'B'), 'reading clears the count, and never moves back');
commit;

-- Editing, removing, pinning ---------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'C1', true);
select public.edit_message((select msg from t), 'Ready for tonight?');
commit;
select pg_temp.expect($$select body = 'Ready for tonight?' and edited_at is not null from comms_messages where id = (select msg from t)$$, 'authors edit their messages');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.edit_message(%s, 'hijack')$$, :'A', (select msg from t)), 'editing someone else''s message, even as an admin');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.pin_message(%s, true)$$, :'C1', (select msg from t)), 'members pinning');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select public.pin_message((select msg from t), true);
commit;
select pg_temp.expect($$select pinned from comms_messages where id = (select msg from t)$$, 'leaders pin');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select public.delete_message((select msg from t));
commit;
select pg_temp.expect($$select deleted_at is not null and body = '' and not pinned from comms_messages where id = (select msg from t)$$, 'leaders remove a message: its text is gone');
select pg_temp.expect($$select exists (select 1 from audit_log where action = 'comms.remove' and details->>'body' like 'Ready for tonight?%')$$, 'removing someone else''s message is logged');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.delete_message(%s)$$, :'C2',
  (select id from comms_messages where author_id = :'B' limit 1)), 'members removing others'' messages');

-- Archiving ----------------------------------------------------------------------------
update operations set status = 'completed' where id = (select op from t);
select pg_temp.expect($$select archived_at is not null from comms_channels where id = (select opch from t)$$, 'completing an op archives its channel');
select pg_temp.expect_error(format($$select set_config('request.jwt.claim.sub', %L, true); set local role authenticated; select public.post_message(%s, 'late')$$, :'B', (select opch from t)), 'posting in an archived channel');
begin;
select pg_temp.expect(format($$select pg_temp.reads(%L, (select opch from t))$$, :'C2'), 'an archived channel can still be read');
commit;

update slots set member_id = null where member_id in (:'C1', :'C3');
select 'ALL COMMS TESTS PASSED';
