-- SELECT: recent messages for the Global Chat
select m.id, p.username, m.content, m.created_at
from public.messages m
join public.profiles p on p.id = m.sender_id
join public.chat_rooms r on r.id = m.room_id
where r.name = 'Global Chat'
order by m.created_at desc
limit 50;

-- INSERT and UPDATE are shown as parameterized application demonstrations
-- insert into public.messages(room_id, sender_id, content)
-- values ((select id from public.chat_rooms where name='Global Chat'), auth.uid(), 'Hello VoidChat');
-- update public.messages set is_deleted=true where id=$1 and sender_id=auth.uid();

-- DELETE demonstration (own message only)
-- delete from public.messages where id=$1 and sender_id=auth.uid();
