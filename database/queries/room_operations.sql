-- Room operations: owner, members, and room messages
select r.room_name, r.room_code, owner.username as owner, count(rm.user_id) as member_count
from public.rooms r
join public.profiles owner on owner.id=r.owner_id
left join public.room_members rm on rm.room_id=r.id
group by r.id, r.room_name, r.room_code, owner.username
order by r.created_at desc;

-- Messages in a room joined by an authenticated account
select rm.id, p.username, rm.content, rm.created_at
from public.room_messages rm
join public.profiles p on p.id=rm.sender_id
join public.room_members membership on membership.room_id=rm.room_id
where membership.user_id=auth.uid()
order by rm.created_at;
