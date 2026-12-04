alter table public.rooms
  add column if not exists room_avatar_url text;

alter table public.rooms
  drop constraint if exists rooms_avatar_url,
  add constraint rooms_avatar_url check (room_avatar_url is null or room_avatar_url ~ '^https?://[^[:space:]]+$');

create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  is_owner boolean;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select owner_id = auth.uid() into is_owner from public.rooms where id=p_room_id;
  if is_owner then raise exception 'owner must delete the room'; end if;
  delete from public.room_members where room_id=p_room_id and user_id=auth.uid();
end;
$$;

create or replace function public.delete_room(p_room_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not exists (select 1 from public.rooms where id=p_room_id and owner_id=auth.uid()) then
    raise exception 'only the owner can delete this room';
  end if;
  delete from public.rooms where id=p_room_id;
end;
$$;

revoke execute on function public.leave_room(uuid) from public, anon;
revoke execute on function public.delete_room(uuid) from public, anon;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.delete_room(uuid) to authenticated;
