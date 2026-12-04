create or replace function public.create_room(p_room_name text, p_room_code text)
returns public.rooms
language plpgsql
security invoker
set search_path = public
as $$
declare
  created public.rooms;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(btrim(p_room_name)) not between 1 and 60 then raise exception 'invalid room name'; end if;
  if p_room_code !~ '^[A-Za-z0-9_-]{16,64}$' then raise exception 'invalid room code'; end if;

  insert into public.rooms(room_name, room_code, owner_id)
  values (btrim(p_room_name), p_room_code, auth.uid())
  returning * into created;

  insert into public.room_members(room_id, user_id)
  values (created.id, auth.uid());

  return created;
end;
$$;

create or replace function public.join_room(p_room_code text)
returns public.rooms
language plpgsql
security invoker
set search_path = public
as $$
declare
  joined public.rooms;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into joined from public.rooms where room_code = p_room_code;
  if joined.id is null then raise exception 'room not found'; end if;

  insert into public.room_members(room_id, user_id)
  values (joined.id, auth.uid())
  on conflict (room_id, user_id) do nothing;

  return joined;
end;
$$;

create or replace function public.send_room_message(p_room_id uuid, p_content text)
returns public.room_messages
language plpgsql
security invoker
set search_path = public
as $$
declare
  sent public.room_messages;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(p_content) not between 1 and 2000 then raise exception 'invalid message length'; end if;
  if btrim(p_content) = '' then raise exception 'message cannot be blank'; end if;
  if not exists (select 1 from public.room_members where room_id=p_room_id and user_id=auth.uid()) then
    raise exception 'not a room member';
  end if;

  insert into public.room_messages(room_id, sender_id, content)
  values (p_room_id, auth.uid(), btrim(p_content))
  returning * into sent;
  return sent;
end;
$$;

revoke execute on function public.create_room(text,text) from public, anon;
revoke execute on function public.join_room(text) from public, anon;
revoke execute on function public.send_room_message(uuid,text) from public, anon;
grant execute on function public.create_room(text,text) to authenticated;
grant execute on function public.join_room(text) to authenticated;
grant execute on function public.send_room_message(uuid,text) to authenticated;
