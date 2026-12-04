-- Room message bodies are not persistent in PostgreSQL.
-- Room metadata and membership remain in Supabase; chat history stays in IndexedDB.

do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_messages'
  ) then
    alter publication supabase_realtime drop table public.room_messages;
  end if;
end $$;

drop table if exists public.room_messages cascade;
drop function if exists public.send_room_message(uuid, text);
