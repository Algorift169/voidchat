create or replace function public.handle_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_moderator()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('moderator','admin')
  );
$$;

create or replace function public.send_message(p_room_id uuid, p_content text)
returns public.messages
language plpgsql
security invoker
set search_path = public
as $$
declare
  sent public.messages;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(p_content) not between 1 and 2000 then raise exception 'invalid message length'; end if;
  if btrim(p_content) = '' then raise exception 'message cannot be blank'; end if;
  insert into public.messages(room_id, sender_id, content)
  values (p_room_id, auth.uid(), btrim(p_content))
  returning * into sent;
  return sent;
end;
$$;
