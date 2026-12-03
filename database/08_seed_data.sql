insert into public.chat_rooms (name, description)
values ('Global Chat', 'The universal public chatroom for VoidChat users.')
on conflict (name) do nothing;
