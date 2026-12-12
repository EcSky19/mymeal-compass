-- Private Storage buckets. Objects live under "<user id>/…" and only their owner can read them.
-- Supabase only (the storage schema does not exist on plain PostgreSQL).
insert into storage.buckets (id, name, public, file_size_limit)
values ('meal-plan-uploads', 'meal-plan-uploads', false, 10485760),
       ('progress-photos', 'progress-photos', false, 10485760)
on conflict (id) do nothing;

create policy "own files: read" on storage.objects for select to authenticated
  using (bucket_id in ('meal-plan-uploads', 'progress-photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files: insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('meal-plan-uploads', 'progress-photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files: delete" on storage.objects for delete to authenticated
  using (bucket_id in ('meal-plan-uploads', 'progress-photos') and (storage.foldername(name))[1] = auth.uid()::text);
