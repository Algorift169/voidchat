drop policy if exists "avatars_select_public" on storage.objects;
drop policy if exists "avatars_insert_self" on storage.objects;
drop policy if exists "avatars_update_self" on storage.objects;
drop policy if exists "avatars_delete_self" on storage.objects;

create policy "avatars_select_public" on storage.objects
for select using (bucket_id = 'avatars');

create policy "avatars_insert_self" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "avatars_update_self" on storage.objects
for update to authenticated
using (
  bucket_id = 'avatars'
  and owner_id = auth.uid()::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "avatars_delete_self" on storage.objects
for delete to authenticated
using (
  bucket_id = 'avatars'
  and owner_id = auth.uid()::text
);
