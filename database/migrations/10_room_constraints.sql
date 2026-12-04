alter table public.rooms
  add constraint rooms_name_not_blank check (btrim(room_name) <> ''),
  add constraint rooms_name_length check (char_length(room_name) between 1 and 60),
  add constraint rooms_code_format check (room_code ~ '^[A-Za-z0-9_-]{16,64}$');


create index if not exists rooms_owner_created_idx on public.rooms(owner_id, created_at desc);
create index if not exists room_members_room_user_idx on public.room_members(room_id, user_id);
create index if not exists room_members_user_room_idx on public.room_members(user_id, room_id);
