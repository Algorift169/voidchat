-- Total messages
select count(*) as total_messages from public.messages;

-- Most active users (top five)
select p.username, count(m.id) as messages
from public.profiles p
join public.messages m on m.sender_id=p.id
group by p.id, p.username
order by messages desc
limit 5;

-- Security-invoker view demonstrations
select * from public.chat_history order by created_at desc limit 20;
select * from public.user_activity order by message_count desc;
select * from public.moderation_stats;

-- Transaction demonstration
begin;
  insert into public.message_reports(message_id, reporter_id, reason)
  values ($1, auth.uid(), 'Demonstration report')
  on conflict (message_id, reporter_id) do nothing;
rollback;
