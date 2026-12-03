create or replace view public.chat_history
with (security_invoker = true) as
select m.id, m.room_id, m.sender_id, p.username, m.content, m.created_at, m.edited_at, m.is_deleted
from public.messages m
join public.profiles p on p.id = m.sender_id;

create or replace view public.user_activity
with (security_invoker = true) as
select p.id, p.username, count(m.id) as message_count,
       max(m.created_at) as last_message_at
from public.profiles p
left join public.messages m on m.sender_id = p.id
group by p.id, p.username;

create or replace view public.moderation_stats
with (security_invoker = true) as
select r.status, count(*) as report_count
from public.message_reports r
group by r.status;
