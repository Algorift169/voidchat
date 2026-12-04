insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('room-avatars', 'room-avatars', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=excluded.public, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "room_avatar_public_read" on storage.objects;
drop policy if exists "room_avatar_owner_insert" on storage.objects;
drop policy if exists "room_avatar_owner_delete" on storage.objects;

create policy "room_avatar_public_read" on storage.objects
for select using (bucket_id='room-avatars');

create policy "room_avatar_owner_insert" on storage.objects
for insert to authenticated
with check (
  bucket_id='room-avatars'
  and exists (
    select 1 from public.rooms r
    where r.id::text=(storage.foldername(name))[1]
      and r.owner_id=auth.uid()
  )
);

create policy "room_avatar_owner_delete" on storage.objects
for delete to authenticated
using (
  bucket_id='room-avatars'
  and exists (
    select 1 from public.rooms r
    where r.id::text=(storage.foldername(name))[1]
      and r.owner_id=auth.uid()
  )
);
