-- Users whose message count is above the average
select username_normalized
from public.profiles
where id in (
  select sender_id
  from public.messages
  group by sender_id
  having count(*) > (
    select avg(user_count) from (
      select count(*) as user_count from public.messages group by sender_id
    ) counts
  )
);

-- Latest message for each room using a correlated subquery
select r.name, m.content, m.created_at
from public.chat_rooms r
join public.messages m on m.id = (
  select latest.id from public.messages latest
  where latest.room_id=r.id
  order by latest.created_at desc limit 1
);
