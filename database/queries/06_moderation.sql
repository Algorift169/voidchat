-- Reported messages and report counts
select m.id, p.username, m.content, count(r.id) as report_count
from public.messages m
join public.profiles p on p.id=m.sender_id
left join public.message_reports r on r.message_id=m.id
group by m.id, p.username
having count(r.id) > 0
order by report_count desc;

-- Pending reports
select r.id, r.reason, r.created_at, m.content, reporter.username as reported_by
from public.message_reports r
join public.messages m on m.id=r.message_id
join public.profiles reporter on reporter.id=r.reporter_id
where r.status='pending'
order by r.created_at;
