alter table public.profiles
  add constraint profiles_username_format check (username_normalized ~ '^[a-z0-9_]{3,24}$'),
  add constraint profiles_username_match check (username_normalized = lower(btrim(username_normalized))),
  add constraint profiles_status_check check (account_status in ('active','suspended')),
  add constraint profiles_role_check check (role in ('member','moderator','admin'));

alter table public.chat_rooms
  add constraint chat_rooms_name_not_blank check (btrim(name) <> '');

alter table public.messages
  add constraint messages_content_not_blank check (btrim(content) <> ''),
  add constraint messages_content_length check (char_length(content) between 1 and 2000);

alter table public.message_reports
  add constraint reports_reason_not_blank check (btrim(reason) <> ''),
  add constraint reports_status_check check (status in ('pending','reviewed','dismissed'));

create index if not exists messages_room_created_idx on public.messages(room_id, created_at desc);
create index if not exists messages_sender_idx on public.messages(sender_id);
create index if not exists reports_status_created_idx on public.message_reports(status, created_at desc);
create index if not exists profiles_username_normalized_idx on public.profiles(username_normalized);
