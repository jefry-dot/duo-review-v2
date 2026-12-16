-- =========================================================================
-- Duo-Review V2 — Private Supabase Storage Bucket for Gemini 3.8 TTS Cache
-- Safe & idempotent: can be re-run in Supabase SQL Editor without data loss.
-- Stores generated audio files per user (`<user_id>/single/<hash>.wav` and
-- `<user_id>/multi/<hash>.wav`) so audio syncs across HP & Laptop with 0
-- repeated Gemini TTS quota usage.
-- =========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tts-audio',
  'tts-audio',
  false,
  5242880,
  array['audio/wav', 'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/webm']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "tts_audio_select_own" on storage.objects;
create policy "tts_audio_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'tts-audio'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "tts_audio_insert_own" on storage.objects;
create policy "tts_audio_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'tts-audio'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "tts_audio_update_own" on storage.objects;
create policy "tts_audio_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'tts-audio'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'tts-audio'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "tts_audio_delete_own" on storage.objects;
create policy "tts_audio_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'tts-audio'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
