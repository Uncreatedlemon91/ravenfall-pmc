-- Notifications: what queues a notice, who can read them, marking read.
-- Run with scripts/test-db.sh (after rls_test, whose admin it reuses).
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
\set N '00000000-0000-0000-0000-0000000000e1'
\set G '00000000-0000-0000-0000-0000000000e2'

-- staff_test answered requests: those queue a notice without the subject.
select pg_temp.expect($$select count(*) > 0 and bool_and(detail ? 'id' and detail ? 'shop' and not detail ? 'subject') from member_notices where kind = 'request'$$, 'answered requests queue a notice, subject left out');

-- Earlier tests queue notices of their own; start from an empty inbox.
delete from member_notices;

insert into auth.users (id, raw_user_meta_data) values
  (:'N', '{"provider_id":"91","full_name":"notified"}'),
  (:'G', '{"provider_id":"92","full_name":"applicant"}');
create temp view unsent as select * from member_notices where read_at is null;

-- Joining gets a welcome; the first rank does not count as a change.
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_member_admin(:'N', 'member', 'active');
commit;
update profiles set rank_id = (select id from ranks where code = 'RCT'), joined_at = now() where id = :'N';
select pg_temp.expect($$select count(*) = 1 and bool_and(kind = 'joined') from unsent$$, 'joining queues one welcome, the first rank nothing');
delete from member_notices;

-- Rank, tier, status ---------------------------------------------------------
update profiles set rank_id = (select id from ranks where code = 'PVT') where id = :'N';
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'rank' and detail->>'to' = 'PVT' and (detail->>'up')::boolean$$, 'promotion queues a rank notice');
update profiles set rank_id = (select id from ranks where code = 'RCT') where id = :'N';
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'rank' and detail->>'to' = 'RCT' and not (detail->>'up')::boolean$$, 'demotion is marked as not up');

begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_member_admin(:'N', 'leader', 'reserve');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'tier' and detail->>'to' = 'leader'$$, 'tier change queues a notice');
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'status' and detail->>'to' = 'reserve'$$, 'status change queues a notice');
update profiles set callsign = 'Notified', bio = 'hello' where id = :'N';
select pg_temp.expect($$select count(*) = 4 from unsent$$, 'editing a callsign or bio queues nothing');

-- Slot -----------------------------------------------------------------------
create temp table v (slot_id bigint);
insert into v select id from slots where member_id is null order by id limit 1;
grant all on v to authenticated;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select assign_slot((select slot_id from v), :'N');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'slot' and detail ? 'role' and detail ? 'unit'$$, 'slot placement queues a notice with role and unit');
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select assign_slot((select slot_id from v), null);
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'slot'$$, 'clearing a slot queues nothing');

-- Quals and awards: approved only ---------------------------------------------
insert into member_quals (member_id, qualification_id, status)
  select :'N', id, 'proposed' from qualifications where code = 'MED';
select pg_temp.expect($$select count(*) = 0 from unsent where kind = 'qual'$$, 'a proposed qualification queues nothing');
update member_quals set status = 'approved' where member_id = :'N';
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'qual' and detail->>'code' = 'MED'$$, 'approving a qualification queues a notice');
insert into member_awards (member_id, award_id, status)
  select :'N', id, 'approved' from awards order by id limit 1;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'award' and detail ? 'name'$$, 'an award given directly queues a notice');

-- Staff post -----------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_staff(:'N', 's6', 'Webmaster');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'staff' and detail->>'shop' = 's6'$$, 'a staff post queues a notice');

-- Guests never get notices ------------------------------------------------------
update profiles set status = 'reserve' where id = :'G';
select pg_temp.expect($$select count(*) = 0 from unsent where member_id = $$ || quote_literal(:'G'), 'guests are left out');

-- Mentors, commendations, request replies ------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select set_mentor(:'N', :'A');
commit;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'mentor' and detail ? 'name'$$, 'a mentor pairing tells the member');
select pg_temp.expect(format($$select count(*) = 1 from unsent where kind = 'mentee' and member_id = %L and detail->>'member_id' = %L$$, :'A', :'N'), 'and tells the mentor');

insert into operations (name, starts_at, status) values ('Notice Op', now() - interval '1 day', 'completed');
insert into commendations (op_id, from_id, to_id, note)
  values ((select id from operations where name = 'Notice Op'), :'A', :'N', 'Held the line on the left flank');
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'commendation' and detail->>'op' = 'Notice Op' and detail ? 'from'$$, 'a commendation queues a notice');
delete from operations where name = 'Notice Op';

insert into requests (kind, subject, requester_id) values ('website', 'Avatar missing', :'N');
create temp table q as select id from requests where requester_id = :'N' and subject = 'Avatar missing';
insert into request_comments (request_id, author_id, body) select id, :'N', 'Any news?' from q;
insert into request_comments (request_id, author_id, body, internal) select id, :'A', 'Check the CDN', true from q;
select pg_temp.expect($$select count(*) = 0 from unsent where kind = 'request_reply'$$, 'own comments and internal notes queue nothing');
insert into request_comments (request_id, author_id, body) select id, :'A', 'Fixed, try again' from q;
select pg_temp.expect($$select count(*) = 1 from unsent where kind = 'request_reply' and detail->>'shop' = 's6'$$, 'a staff reply queues a notice');

-- Who can see them -------------------------------------------------------------
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N', true);
select pg_temp.expect($$select count(*) > 0 and bool_and(member_id = auth.uid()) from member_notices$$, 'members read their own notices only');
select pg_temp.expect_error($$insert into member_notices (member_id, kind) values (auth.uid(), 'award')$$, 'member writes a notice');
select pg_temp.expect_error($$update member_notices set read_at = now()$$, 'member updates notices directly');
select pg_temp.expect_error($$select queue_notice(auth.uid(), 'award', '{}')$$, 'member queues a notice');
select pg_temp.expect_error($$select prune_notices()$$, 'member prunes notices');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'A', true);
select pg_temp.expect(format($$select count(*) = 0 from member_notices where member_id = %L$$, :'N'), 'admins do not read other members'' notices');
commit;
begin; set local role anon;
select pg_temp.expect_error($$select count(*) from member_notices$$, 'visitor reads notices');
select pg_temp.expect_error($$select mark_notices_read()$$, 'visitor marks notices read');
commit;

-- Marking read ------------------------------------------------------------------
create temp table mine as select id from member_notices where member_id = :'N' order by id;
grant select on mine to authenticated;
begin; set local role authenticated; select set_config('request.jwt.claim.sub', :'N', true);
select pg_temp.expect($$select mark_notices_read(array[(select min(id) from mine)]) = 1$$, 'mark one read');
select pg_temp.expect(format($$select mark_notices_read(array[(select min(id) from member_notices where member_id = %L)]) = 0$$, :'A'), 'cannot mark someone else''s');
select pg_temp.expect($$select mark_notices_read() = (select count(*) - 1 from mine)$$, 'mark all read');
select pg_temp.expect($$select count(*) = 0 from member_notices where read_at is null$$, 'nothing left unread');
commit;

-- Pruning -------------------------------------------------------------------------
update member_notices set created_at = now() - interval '100 days' where id = (select min(id) from mine);
begin; set local role service_role;
select pg_temp.expect($$select prune_notices() = 1$$, 'old read notices are pruned');
commit;

do $$ begin raise notice 'ALL NOTICE TESTS PASSED'; end $$;
