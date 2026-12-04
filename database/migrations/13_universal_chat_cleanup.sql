-- Universal Chat retention runs in UTC in a scheduled Edge Function.
-- Retention interpretation: for each run, delete messages earlier than start of 2 UTC calendar days ago,
-- preserving the current UTC day and the immediately previous UTC day.
create or replace function public.cleanup_universal_chat(p_now timestamptz default now())
returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  deleted_count bigint;
begin
  delete from public.messages
  where room_id = (select id from public.chat_rooms where name = 'Global Chat')
    and created_at < date_trunc('day', p_now at time zone 'UTC') - interval '2 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke execute on function public.cleanup_universal_chat(timestamptz) from public, anon, authenticated;
