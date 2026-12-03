-- COUNT and GROUP BY: messages per user
select p.username, count(m.id) as message_count
from public.profiles p
left join public.messages m on m.sender_id=p.id
group by p.id, p.username
order by message_count desc;

-- HAVING: users with at least five messages
select p.username, count(*) as message_count
from public.profiles p
join public.messages m on m.sender_id=p.id
group by p.id, p.username
having count(*) >= 5
order by message_count desc;

-- Messages grouped by UTC day
select date_trunc('day', created_at) as utc_day, count(*)
from public.messages
group by utc_day
order by utc_day desc;
