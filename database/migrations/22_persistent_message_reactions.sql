create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🔥', '👏')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create table if not exists public.private_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.private_messages(message_id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🔥', '👏')),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id and user_id in (sender_id, recipient_id)),
  unique (message_id, user_id, emoji)
);

create table if not exists public.room_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.room_messages(message_id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🔥', '👏')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists message_reactions_message_idx on public.message_reactions(message_id);
create index if not exists private_message_reactions_message_idx on public.private_message_reactions(message_id);
create index if not exists room_message_reactions_room_message_idx on public.room_message_reactions(room_id, message_id);

alter table public.message_reactions enable row level security;
alter table public.private_message_reactions enable row level security;
alter table public.room_message_reactions enable row level security;

drop policy if exists "message_reactions_read_visible" on public.message_reactions;
create policy "message_reactions_read_visible" on public.message_reactions
for select to authenticated
using (exists (
  select 1 from public.messages m
  where m.id = message_reactions.message_id and not m.is_deleted
));

drop policy if exists "message_reactions_insert_self" on public.message_reactions;
create policy "message_reactions_insert_self" on public.message_reactions
for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.messages m
    where m.id = message_reactions.message_id and not m.is_deleted
  )
);

drop policy if exists "message_reactions_delete_self" on public.message_reactions;
create policy "message_reactions_delete_self" on public.message_reactions
for delete to authenticated
using (user_id = auth.uid());

drop policy if exists "private_message_reactions_read_participant" on public.private_message_reactions;
create policy "private_message_reactions_read_participant" on public.private_message_reactions
for select to authenticated
using (exists (
  select 1 from public.private_messages m
  where m.message_id = private_message_reactions.message_id
    and m.sender_id = private_message_reactions.sender_id
    and m.recipient_id = private_message_reactions.recipient_id
    and (m.sender_id = auth.uid() or m.recipient_id = auth.uid())
));

drop policy if exists "private_message_reactions_insert_participant" on public.private_message_reactions;
create policy "private_message_reactions_insert_participant" on public.private_message_reactions
for insert to authenticated
with check (
  user_id = auth.uid()
  and user_id in (sender_id, recipient_id)
  and exists (
    select 1 from public.private_messages m
    where m.message_id = private_message_reactions.message_id
      and m.sender_id = private_message_reactions.sender_id
      and m.recipient_id = private_message_reactions.recipient_id
      and not m.is_deleted
  )
);

drop policy if exists "private_message_reactions_delete_self" on public.private_message_reactions;
create policy "private_message_reactions_delete_self" on public.private_message_reactions
for delete to authenticated
using (user_id = auth.uid());

drop policy if exists "room_message_reactions_read_member" on public.room_message_reactions;
create policy "room_message_reactions_read_member" on public.room_message_reactions
for select to authenticated
using (
  public.is_room_member(room_id)
  and exists (
    select 1 from public.room_messages m
    where m.message_id = room_message_reactions.message_id
      and m.room_id = room_message_reactions.room_id and not m.is_deleted
  )
);

drop policy if exists "room_message_reactions_insert_member" on public.room_message_reactions;
create policy "room_message_reactions_insert_member" on public.room_message_reactions
for insert to authenticated
with check (
  user_id = auth.uid()
  and public.is_room_member(room_id)
  and exists (
    select 1 from public.room_messages m
    where m.message_id = room_message_reactions.message_id
      and m.room_id = room_message_reactions.room_id and not m.is_deleted
  )
);

drop policy if exists "room_message_reactions_delete_self" on public.room_message_reactions;
create policy "room_message_reactions_delete_self" on public.room_message_reactions
for delete to authenticated
using (user_id = auth.uid() and public.is_room_member(room_id));

revoke all on public.message_reactions, public.private_message_reactions, public.room_message_reactions from anon, authenticated;
grant select, insert, delete on public.message_reactions, public.private_message_reactions, public.room_message_reactions to authenticated;

alter table public.message_reactions replica identity full;
alter table public.private_message_reactions replica identity full;
alter table public.room_message_reactions replica identity full;

do $$
begin
  if exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime' and not puballtables
  ) then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
    ) then
      alter publication supabase_realtime add table public.message_reactions;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'private_message_reactions'
    ) then
      alter publication supabase_realtime add table public.private_message_reactions;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_message_reactions'
    ) then
      alter publication supabase_realtime add table public.room_message_reactions;
    end if;
  end if;
end;
$$;
