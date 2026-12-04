-- Remove unauthenticated Data API access before restoring least-privilege grants.
revoke all on public.profiles from anon;
revoke all on public.chat_rooms from anon;
revoke all on public.messages from anon;
revoke all on public.message_reports from anon;
revoke all on public.chat_history from anon;
revoke all on public.user_activity from anon;
revoke all on public.moderation_stats from anon;
revoke execute on function public.send_message(uuid, text) from anon;
revoke execute on function public.send_message(uuid, text) from public;

-- Authenticated users receive only operations required by the application.
revoke all on public.profiles from authenticated;
revoke all on public.chat_rooms from authenticated;
revoke all on public.messages from authenticated;
revoke all on public.message_reports from authenticated;
revoke all on public.chat_history from authenticated;
revoke all on public.user_activity from authenticated;
revoke all on public.moderation_stats from authenticated;

grant select, update on public.profiles to authenticated;
grant select on public.chat_rooms to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update on public.message_reports to authenticated;
grant select on public.chat_history, public.user_activity, public.moderation_stats to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
