alter table public.profiles
  add column if not exists display_name varchar(50),
  add column if not exists bio varchar(300),
  add column if not exists avatar_url text,
  add column if not exists social_link_1 text,
  add column if not exists social_link_2 text;

alter table public.profiles
  drop constraint if exists profiles_display_name_length,
  drop constraint if exists profiles_bio_length,
  drop constraint if exists profiles_social_link_1_url,
  drop constraint if exists profiles_social_link_2_url,
  drop constraint if exists profiles_avatar_url;

alter table public.profiles
  add constraint profiles_display_name_length check (display_name is null or char_length(display_name) between 1 and 50),
  add constraint profiles_bio_length check (bio is null or char_length(bio) <= 300),
  add constraint profiles_social_link_1_url check (social_link_1 is null or social_link_1 ~ '^https?://[^[:space:]]+$'),
  add constraint profiles_social_link_2_url check (social_link_2 is null or social_link_2 ~ '^https?://[^[:space:]]+$'),
  add constraint profiles_avatar_url check (avatar_url is null or avatar_url ~ '^https?://[^[:space:]]+$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop view if exists public.chat_history;
create view public.chat_history
with (security_invoker = true) as
select m.id, m.room_id, m.sender_id, p.username, p.display_name, p.avatar_url,
       m.content, m.created_at, m.edited_at, m.is_deleted
from public.messages m
join public.profiles p on p.id = m.sender_id;
