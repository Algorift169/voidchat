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
  room_owner uuid;
  next_owner uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select owner_id into room_owner from public.rooms where id=p_room_id;
  if room_owner is null then raise exception 'room not found'; end if;

  if room_owner = auth.uid() then
    select user_id into next_owner
    from public.room_members
    where room_id=p_room_id and user_id<>auth.uid()
    order by joined_at asc
    limit 1;

    if next_owner is not null then
      update public.rooms set owner_id=next_owner where id=p_room_id;
    else
      delete from public.rooms where id=p_room_id;
      return;
    end if;
  end if;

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
