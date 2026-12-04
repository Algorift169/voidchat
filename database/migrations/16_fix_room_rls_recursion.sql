-- Break room_members self-recursive RLS by using a SECURITY DEFINER membership lookup.
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = p_room_id
      and user_id = auth.uid()
  );
$$;

revoke execute on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;

drop policy if exists "room_members_read_member" on public.room_members;
drop policy if exists "rooms_read_member" on public.rooms;

create policy "room_members_read_member" on public.room_members
for select to authenticated using (
  user_id = auth.uid()
  or exists (
    select 1 from public.rooms r
    where r.id = room_members.room_id
      and r.owner_id = auth.uid()
  )
);

create policy "rooms_read_member" on public.rooms
for select to authenticated using (
  owner_id = auth.uid()
  or public.is_room_member(id)
);
