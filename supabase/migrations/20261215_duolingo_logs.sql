-- =========================================================================
-- Duo-Review V2 — Duolingo Companion Stage 1 Migration (`duolingo_logs`)
-- Safe & idempotent: can be re-run in Supabase SQL Editor without data loss.
-- Note: Verified `vocab_cards.source_module` & `error_patterns.source_module`
-- have no CHECK constraints, so 'duolingo_scan' is already permitted.
-- =========================================================================

create table if not exists public.duolingo_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null default 'English',
  log_date date not null default current_date,
  source_type text not null default 'images' check (source_type in ('images', 'pdf', 'mixed')),
  page_count integer not null default 1 check (page_count >= 1),
  summary_title text not null,
  activity_summary text not null default '',
  estimated_level text not null default '',
  topics_json jsonb not null default '[]'::jsonb,
  patterns_json jsonb not null default '[]'::jsonb,
  mistakes_json jsonb not null default '[]'::jsonb,
  words_saved_count integer not null default 0 check (words_saved_count >= 0),
  saved_words_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_duolingo_logs_user_lang_date
  on public.duolingo_logs(user_id, target_lang, log_date desc, created_at desc);

alter table public.duolingo_logs enable row level security;

drop policy if exists "own_duolingo_logs" on public.duolingo_logs;
create policy "own_duolingo_logs" on public.duolingo_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
