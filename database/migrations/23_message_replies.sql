alter table public.messages
  add column if not exists reply_to_message_id uuid
  references public.messages(id) on delete set null;

alter table public.private_messages
  add column if not exists reply_to_message_id uuid
  references public.private_messages(message_id) on delete set null;

alter table public.room_messages
  add column if not exists reply_to_message_id uuid
  references public.room_messages(message_id) on delete set null;

create or replace function public.validate_universal_message_reply()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if new.reply_to_message_id is null then return new; end if;
  if new.id = new.reply_to_message_id or not exists (
    select 1
    from public.messages target
    where target.id = new.reply_to_message_id
      and target.room_id = new.room_id
  ) then
    raise exception 'reply target must be a message in this chat';
  end if;
  return new;
end;
$$;

create or replace function public.validate_private_message_reply()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if new.reply_to_message_id is null then return new; end if;
  if new.message_id = new.reply_to_message_id or not exists (
    select 1
    from public.private_messages target
    where target.message_id = new.reply_to_message_id
      and (
        (target.sender_id = new.sender_id and target.recipient_id = new.recipient_id)
        or (target.sender_id = new.recipient_id and target.recipient_id = new.sender_id)
      )
  ) then
    raise exception 'reply target must be in this conversation';
  end if;
  return new;
end;
$$;

create or replace function public.validate_room_message_reply()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if new.reply_to_message_id is null then return new; end if;
  if new.message_id = new.reply_to_message_id or not exists (
    select 1
    from public.room_messages target
    where target.message_id = new.reply_to_message_id
      and target.room_id = new.room_id
  ) then
    raise exception 'reply target must be in this room';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_validate_reply_target on public.messages;
create trigger messages_validate_reply_target
before insert or update of reply_to_message_id on public.messages
for each row execute function public.validate_universal_message_reply();

drop trigger if exists private_messages_validate_reply_target on public.private_messages;
create trigger private_messages_validate_reply_target
before insert or update of reply_to_message_id on public.private_messages
for each row execute function public.validate_private_message_reply();

drop trigger if exists room_messages_validate_reply_target on public.room_messages;
create trigger room_messages_validate_reply_target
before insert or update of reply_to_message_id on public.room_messages
for each row execute function public.validate_room_message_reply();

create or replace function public.send_message(
  p_room_id uuid,
  p_content text,
  p_reply_to_message_id uuid
)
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

  insert into public.messages(room_id, sender_id, content, reply_to_message_id)
  values (p_room_id, auth.uid(), btrim(p_content), p_reply_to_message_id)
  returning * into sent;
  return sent;
end;
$$;

revoke all on function public.send_message(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.send_message(uuid, text, uuid) to authenticated;

create or replace view public.chat_history
with (security_invoker = true) as
select m.id, m.room_id, m.sender_id, p.username, p.display_name, p.avatar_url,
       m.content, m.created_at, m.edited_at, m.is_deleted, m.reply_to_message_id
from public.messages m
join public.profiles p on p.id = m.sender_id;
