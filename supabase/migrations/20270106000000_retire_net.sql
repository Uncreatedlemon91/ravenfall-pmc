-- The Net (20270104000000_comms, 20270105000000_net_members) is retired: the
-- site no longer has text channels, mentor chats or phone alerts.
--
-- This switches it off without deleting anything: no new channels or welcome
-- posts, and no access for members through the API. The messages stay in the
-- database until someone decides to delete them.

drop trigger if exists comms_unit_channel on public.units;
drop trigger if exists comms_op_channel on public.operations;
drop trigger if exists comms_member_events on public.profiles;

do $$
begin
  if exists (select 1 from pg_publication_tables
              where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comms_messages') then
    alter publication supabase_realtime drop table public.comms_messages;
  end if;
end $$;

revoke all on public.comms_channels, public.comms_messages, public.comms_reads, public.push_subscriptions
  from anon, authenticated;

revoke execute on function
  public.can_read_channel(bigint),
  public.my_channels(),
  public.channel_roster(bigint),
  public.mark_channel_read(bigint, bigint),
  public.post_message(bigint, text),
  public.edit_message(bigint, text),
  public.delete_message(bigint),
  public.pin_message(bigint, boolean),
  public.save_push_subscription(text, text, text),
  public.delete_push_subscription(text)
from public, anon, authenticated;
revoke execute on function public.claim_push_notices() from service_role;
