-- =====================================================================
-- DUO-REVIEW V2 DATABASE SCHEMA (SUPABASE / POSTGRESQL)
-- Hardened with Supabase & Postgres Best Practices:
-- - (select auth.uid()) in RLS policies for per-statement caching
-- - Explicit TO authenticated role scoping
-- - Revoked PUBLIC execute on SECURITY DEFINER trigger function
-- - Atomic RPC increment_study_seconds with SECURITY INVOKER
-- =====================================================================

-- 1. Profil Pengguna & Target Belajar
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  target_lang text not null default 'English',
  native_lang text not null default 'Indonesian',
  cefr_level text not null default 'B1', -- A1, A2, B1, B2, C1
  toefl_track text not null default 'ITP', -- ITP atau IBT
  daily_goal_minutes integer not null default 30 check (daily_goal_minutes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trigger otomatis membuat baris profile setiap kali user baru daftar di Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  candidate_username text;
begin
  base_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1) || '_' || substr(new.id::text, 1, 4)
  );
  candidate_username := lower(regexp_replace(base_username, '[^a-zA-Z0-9_.-]', '_', 'g'));

  if exists (select 1 from public.profiles where username = candidate_username) then
    candidate_username := candidate_username || '_' || substr(new.id::text, 1, 4);
  end if;

  insert into public.profiles (id, username, target_lang, native_lang, cefr_level, toefl_track)
  values (
    new.id,
    candidate_username,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'target_lang'), ''), 'English'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'native_lang'), ''), 'Indonesian'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'cefr_level'), ''), 'B1'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'toefl_track'), ''), 'ITP')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Security best practice: trigger functions do not need PUBLIC/anon/authenticated EXECUTE
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Kartu Kosakata (TERPISAH PER BAHASA via target_lang)
create table if not exists public.vocab_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null default 'English',
  word text not null,
  meaning text not null,
  ipa_phonetics text not null default '', -- Contoh: "/ɪnˈev.ɪ.tə.bəl/"
  example text not null default '',
  example_translation text not null default '',
  unit text not null default '',
  notes text not null default '',
  -- Kolom SM-2 Spaced Repetition
  reps integer not null default 0,
  ef numeric(4,2) not null default 2.50,
  interval_days integer not null default 0,
  due_date date not null default current_date,
  last_review date,
  lapses integer not null default 0,
  total_reviews integer not null default 0,
  correct_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, target_lang, word)
);

-- 3. Bank Soal Cache (Hemat Kuota AI)
create table if not exists public.question_bank (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid references public.vocab_cards(id) on delete cascade,
  target_lang text not null,
  q_type text not null, -- mc_meaning, assemble, listen, cloze, translate
  prompt text not null default '',
  audio_text text not null default '',
  sentence text not null default '',
  hint text not null default '',
  options_json jsonb not null default '[]'::jsonb,
  tokens_json jsonb not null default '[]'::jsonb,
  answer text not null,
  explanation text not null default '',
  times_used integer not null default 1,
  created_at timestamptz not null default now()
);

-- 4. Log Review SM-2 (Streak & Akurasi 7 Hari)
create table if not exists public.review_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid references public.vocab_cards(id) on delete set null,
  target_lang text not null,
  word text not null,
  q_type text not null,
  is_correct boolean not null,
  grade integer not null check (grade in (1, 3, 4, 5)),
  interval_after integer not null,
  reviewed_at timestamptz not null default now(),
  review_date date not null default current_date
);

-- 5. Sinkronisasi Waktu Belajar Harian (Lintas HP & Laptop)
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  study_date date not null default current_date,
  active_seconds integer not null default 0 check (active_seconds >= 0),
  updated_at timestamptz not null default now(),
  unique(user_id, study_date)
);

-- RPC Atomic Increment agar HP & Laptop tidak saling menimpa waktu belajar
create or replace function public.increment_study_seconds(p_date date, p_delta integer)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_safe_delta integer := least(greatest(0, coalesce(p_delta, 0)), 300);
  new_total integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.study_sessions (user_id, study_date, active_seconds, updated_at)
  values (v_uid, p_date, v_safe_delta, now())
  on conflict (user_id, study_date)
  do update set
    active_seconds = public.study_sessions.active_seconds + v_safe_delta,
    updated_at = now()
  returning active_seconds into new_total;

  return new_total;
end;
$$;

grant execute on function public.increment_study_seconds(date, integer) to authenticated;

-- 6. Riwayat Skor & Analisis Kelemahan TOEFL / Speaking / Writing
create table if not exists public.toefl_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null default 'English',
  section text not null, -- structure, error, vocab, reading, listening, writing, speaking, shadowing, mock_itp, mock_ibt
  topic_tag text not null default '',
  total_questions integer not null default 0,
  correct_count integer not null default 0,
  score_percent numeric(5,2),
  estimated_score integer, -- Misal 310-677 (ITP) atau 0-30/0-120 (iBT)
  time_spent_seconds integer not null default 0,
  ai_feedback_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 7. Progres Modul & Placement Test
create table if not exists public.module_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null,
  module_id text not null,
  completed boolean not null default false,
  quiz_passed boolean not null default false,
  best_score integer not null default 0,
  updated_at timestamptz not null default now(),
  unique(user_id, target_lang, module_id)
);

-- 8. Riwayat Chat Coach AI Persisten
create table if not exists public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null,
  role text not null check (role in ('user', 'assistant')),
  content_json jsonb not null,
  created_at timestamptz not null default now()
);

-- Index Performa Query & Foreign Keys
create index if not exists idx_vocab_user_lang_due on public.vocab_cards(user_id, target_lang, due_date);
create index if not exists idx_qbank_user_card on public.question_bank(user_id, card_id);
create index if not exists idx_qbank_card_id on public.question_bank(card_id);
create index if not exists idx_logs_user_lang_date on public.review_logs(user_id, target_lang, review_date);
create index if not exists idx_logs_card_id on public.review_logs(card_id);
create index if not exists idx_study_user_date on public.study_sessions(user_id, study_date desc);
create index if not exists idx_attempts_user_section on public.toefl_attempts(user_id, section, created_at desc);
create index if not exists idx_module_user_lang on public.module_progress(user_id, target_lang);
create index if not exists idx_coach_user_lang_time on public.coach_messages(user_id, target_lang, created_at asc);

-- Aktifkan Row Level Security (RLS) pada semua tabel
alter table public.profiles enable row level security;
alter table public.vocab_cards enable row level security;
alter table public.question_bank enable row level security;
alter table public.review_logs enable row level security;
alter table public.study_sessions enable row level security;
alter table public.toefl_attempts enable row level security;
alter table public.module_progress enable row level security;
alter table public.coach_messages enable row level security;

-- Policy RLS: setiap user authenticated hanya bisa mengelola datanya sendiri
drop policy if exists "own_profile" on public.profiles;
create policy "own_profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "own_vocab" on public.vocab_cards;
create policy "own_vocab" on public.vocab_cards
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own_qbank" on public.question_bank;
create policy "own_qbank" on public.question_bank
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own_logs" on public.review_logs;
create policy "own_logs" on public.review_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own_study_time" on public.study_sessions;
create policy "own_study_time" on public.study_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own_toefl_attempts" on public.toefl_attempts;
create policy "own_toefl_attempts" on public.toefl_attempts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own_module_progress" on public.module_progress;
create policy "own_module_progress" on public.module_progress
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own_coach_messages" on public.coach_messages;
create policy "own_coach_messages" on public.coach_messages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
