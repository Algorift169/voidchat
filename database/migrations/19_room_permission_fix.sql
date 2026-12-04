-- Restore explicit Data API privileges required by authenticated room operations.
revoke all on public.rooms from authenticated;
revoke all on public.room_members from authenticated;

grant select, insert, update on public.rooms to authenticated;
grant select, insert, delete on public.room_members to authenticated;

-- Join lookup must be server-validated and not depend on member-only room SELECT RLS.
create or replace function public.join_room(p_room_code text)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  joined public.rooms;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_room_code !~ '^[A-Za-z0-9_-]{16,64}$' then raise exception 'invalid room code'; end if;

  select * into joined
  from public.rooms
  where room_code = p_room_code;

  if joined.id is null then raise exception 'room not found'; end if;

  insert into public.room_members(room_id, user_id)
  values (joined.id, auth.uid())
  on conflict (room_id, user_id) do nothing;

  return joined;
end;
$$;

revoke execute on function public.join_room(text) from public, anon;
grant execute on function public.join_room(text) to authenticated;

-- Owner-only room profile updates through the table remain protected by an owner policy.
drop policy if exists "rooms_update_owner" on public.rooms;
create policy "rooms_update_owner" on public.rooms
for update to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());
