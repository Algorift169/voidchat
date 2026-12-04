alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_messages enable row level security;

create policy "rooms_read_member" on public.rooms
for select to authenticated using (
  exists (select 1 from public.room_members rm where rm.room_id = rooms.id and rm.user_id = auth.uid())
);

create policy "rooms_create_owner" on public.rooms
for insert to authenticated
with check (owner_id = auth.uid());

create policy "room_members_read_member" on public.room_members
for select to authenticated using (
  exists (select 1 from public.room_members own where own.room_id = room_members.room_id and own.user_id = auth.uid())
);

create policy "room_members_join_self" on public.room_members
for insert to authenticated
with check (user_id = auth.uid());

create policy "room_messages_read_member" on public.room_messages
for select to authenticated using (
  exists (select 1 from public.room_members rm where rm.room_id = room_messages.room_id and rm.user_id = auth.uid())
);

create policy "room_messages_insert_member" on public.room_messages
for insert to authenticated
with check (
  sender_id = auth.uid()
  and exists (select 1 from public.room_members rm where rm.room_id = room_messages.room_id and rm.user_id = auth.uid())
);

create policy "room_messages_update_self" on public.room_messages
for update to authenticated
using (sender_id = auth.uid())
with check (sender_id = auth.uid());

revoke all on public.rooms, public.room_members, public.room_messages from anon;
revoke all on public.rooms, public.room_members, public.room_messages from authenticated;
grant select, insert on public.rooms to authenticated;
grant select, insert on public.room_members to authenticated;
grant select, insert, update on public.room_messages to authenticated;
