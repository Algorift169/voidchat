create table if not exists public.room_messages (
  message_id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_id uuid not null constraint room_messages_sender_id_fkey references public.profiles(id) on delete cascade,
  content varchar(2000) not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  is_deleted boolean not null default false,
  constraint room_messages_content_check check (
    (is_deleted and content = '')
    or (not is_deleted and char_length(btrim(content)) between 1 and 2000)
  )
);

create table if not exists public.private_messages (
  message_id uuid primary key default gen_random_uuid(),
  sender_id uuid not null constraint private_messages_sender_id_fkey references public.profiles(id) on delete cascade,
  recipient_id uuid not null constraint private_messages_recipient_id_fkey references public.profiles(id) on delete cascade,
  content varchar(2000) not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  is_deleted boolean not null default false,
  read_at timestamptz,
  constraint private_messages_distinct_users check (sender_id <> recipient_id),
  constraint private_messages_content_check check (
    (is_deleted and content = '')
    or (not is_deleted and char_length(btrim(content)) between 1 and 2000)
  )
);

create index if not exists room_messages_room_created_idx
  on public.room_messages(room_id, created_at, message_id);
create index if not exists private_messages_sender_created_idx
  on public.private_messages(sender_id, created_at, message_id);
create index if not exists private_messages_recipient_created_idx
  on public.private_messages(recipient_id, created_at, message_id);

alter table public.room_messages enable row level security;
alter table public.private_messages enable row level security;

drop policy if exists "room_messages_read_member" on public.room_messages;
create policy "room_messages_read_member" on public.room_messages
for select to authenticated
using (public.is_room_member(room_id));

drop policy if exists "room_messages_insert_member" on public.room_messages;
create policy "room_messages_insert_member" on public.room_messages
for insert to authenticated
with check (sender_id = auth.uid() and public.is_room_member(room_id));

drop policy if exists "room_messages_update_self" on public.room_messages;
create policy "room_messages_update_self" on public.room_messages
for update to authenticated
using (sender_id = auth.uid() and public.is_room_member(room_id))
with check (sender_id = auth.uid() and public.is_room_member(room_id));

drop policy if exists "private_messages_read_participant" on public.private_messages;
create policy "private_messages_read_participant" on public.private_messages
for select to authenticated
using (sender_id = auth.uid() or recipient_id = auth.uid());

drop policy if exists "private_messages_insert_sender" on public.private_messages;
create policy "private_messages_insert_sender" on public.private_messages
for insert to authenticated
with check (sender_id = auth.uid() and sender_id <> recipient_id);

drop policy if exists "private_messages_update_sender" on public.private_messages;
create policy "private_messages_update_sender" on public.private_messages
for update to authenticated
using (sender_id = auth.uid())
with check (sender_id = auth.uid());

revoke all on public.room_messages, public.private_messages from anon, authenticated;
grant select, insert on public.room_messages, public.private_messages to authenticated;
grant update (content, edited_at, is_deleted) on public.room_messages, public.private_messages to authenticated;

create or replace function public.mark_private_conversation_read(p_sender_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;

  update public.private_messages
  set read_at = coalesce(read_at, now())
  where sender_id = p_sender_id
    and recipient_id = auth.uid()
    and read_at is null;
end;
$$;

revoke execute on function public.mark_private_conversation_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_private_conversation_read(uuid) to authenticated;

alter table public.room_messages replica identity full;
alter table public.private_messages replica identity full;

do $$
begin
  if exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime' and not puballtables
  ) then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_messages'
    ) then
      alter publication supabase_realtime add table public.room_messages;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'private_messages'
    ) then
      alter publication supabase_realtime add table public.private_messages;
    end if;
  end if;
end;
$$;
