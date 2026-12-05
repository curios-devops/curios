-- Ask your file: a private bucket for the photos and documents a reader attaches to a question.
-- Anyone (guests too) may upload; nobody may read through the API. fetch-openai signs a
-- short-lived URL with the service role so OpenAI can read the file for that one answer.
-- 20 MB is the hard cap (paid accounts); the app caps guests and free accounts lower
-- (VITE_UPLOAD_MAX_MB_*). storage-retention deletes files after a day.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ask-files', 'ask-files', false, 20971520,
  array[
    'image/png', 'image/jpeg', 'image/webp',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv', 'text/plain', 'text/markdown'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ask-files: anyone can upload" on storage.objects;
create policy "ask-files: anyone can upload"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'ask-files' and (storage.foldername(name))[1] = 'uploads');
