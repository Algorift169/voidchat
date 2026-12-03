-- INNER JOIN: messages and sender profiles
select m.id, p.username, r.name, m.content, m.created_at
from public.messages m
inner join public.profiles p on p.id=m.sender_id
inner join public.chat_rooms r on r.id=m.room_id;

-- LEFT JOIN: all users and any message activity
select p.username, m.id as message_id, m.created_at
from public.profiles p
left join public.messages m on m.sender_id=p.id
order by p.username, m.created_at;
