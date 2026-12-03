alter table public.profiles enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.messages enable row level security;
alter table public.message_reports enable row level security;

-- Profiles
create policy "profiles_public_read_authenticated" on public.profiles
for select to authenticated using (true);

create policy "profiles_update_self" on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- Chat rooms
create policy "rooms_read_authenticated" on public.chat_rooms
for select to authenticated using (true);

-- Messages
create policy "messages_read_authenticated" on public.messages
for select to authenticated using (room_id in (
  select id from public.chat_rooms where name = 'Global Chat'
));

create policy "messages_insert_self" on public.messages
for insert to authenticated
with check (
  sender_id = auth.uid()
  and room_id in (select id from public.chat_rooms where name = 'Global Chat')
);

create policy "messages_update_self" on public.messages
for update to authenticated
using (sender_id = auth.uid())
with check (sender_id = auth.uid());

create policy "messages_delete_self" on public.messages
for delete to authenticated
using (sender_id = auth.uid());

-- Reports
create policy "reports_read_own_or_moderator" on public.message_reports
for select to authenticated using (
  reporter_id = auth.uid() or public.is_moderator()
);

create policy "reports_insert_self" on public.message_reports
for insert to authenticated
with check (reporter_id = auth.uid());

create policy "reports_moderator_update" on public.message_reports
for update to authenticated
using (public.is_moderator())
with check (public.is_moderator());

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.chat_rooms, public.chat_history, public.user_activity to anon, authenticated;
grant update on public.profiles to authenticated;
grant select on public.messages to anon, authenticated;
grant insert, update, delete on public.messages to authenticated;
grant select, insert on public.message_reports to authenticated;
grant update on public.message_reports to authenticated;
grant select on public.moderation_stats to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
