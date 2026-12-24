-- Deletes what The Net left behind (retired in 20270106000000_retire_net):
-- its messages, channels, alert devices, inbox notices and functions.
-- No cascades: this fails rather than removing anything that depends on them.

delete from public.member_notices where kind in ('mention', 'direct');
drop index public.member_notices_unpushed;
alter table public.member_notices drop column pushed_at;
alter table public.member_notices drop constraint member_notices_kind_check;
alter table public.member_notices add constraint member_notices_kind_check check (kind in (
  'joined', 'rank', 'tier', 'status', 'slot', 'qual', 'award', 'staff',
  'request', 'request_reply', 'commendation', 'mentor', 'mentee',
  'op_published', 'op_changed', 'op_cancelled', 'op_slot', 'op_signup_closing',
  'swap_request', 'swap_answer', 'squad_note',
  'application', 'approval', 'shop_request', 'attendance_due', 'op_message', 'op_nudge'));

drop function public.claim_push_notices();
drop function public.save_push_subscription(text, text, text);
drop function public.delete_push_subscription(text);
drop function public.comms_unit_channel();
drop function public.comms_op_channel();
drop function public.comms_member_events();
drop function public.post_system_message(bigint, text, boolean);
drop function public.post_message(bigint, text);
drop function public.edit_message(bigint, text);
drop function public.delete_message(bigint);
drop function public.pin_message(bigint, boolean);
drop function public.mark_channel_read(bigint, bigint);
drop function public.channel_roster(bigint);
drop function public.my_channels();
drop function public.mentor_chat_name(uuid);
drop function public.channel_name(public.comms_channels);

drop table public.push_subscriptions;
drop table public.comms_reads;
drop table public.comms_messages;
drop table public.comms_channels;
drop function public.can_read_channel(bigint);
drop function public.channel_people(bigint);
drop function public.recruit_rank();
