-- =========================================================================
-- Duo-Review V2 — Fase 1 Migration (English-First, Personal / Small-Group)
-- Safe & idempotent: can be re-run in Supabase SQL Editor without data loss.
-- =========================================================================

-- 1) Extend profiles (keeps existing daily_goal_minutes & target_lang intact)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS learning_track text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS target_score integer DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS target_date date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS rest_tokens integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS perfect_days_streak integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_learning_track_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_learning_track_check
      CHECK (learning_track IS NULL OR learning_track IN ('general', 'toefl', 'both'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_rest_tokens_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_rest_tokens_check
      CHECK (rest_tokens >= 0 AND rest_tokens <= 2);
  END IF;
END $$;

-- 2) Extend vocab_cards with Mistake-to-SM2 metadata
ALTER TABLE public.vocab_cards
  ADD COLUMN IF NOT EXISTS source_module text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS grammar_tag text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_vocab_cards_source_module
  ON public.vocab_cards (user_id, target_lang, source_module);

-- 3) New table: daily_missions (3-Slot Daily Stack + Earned Rest Day)
CREATE TABLE IF NOT EXISTS public.daily_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_lang text NOT NULL DEFAULT 'English',
  mission_date date NOT NULL,
  review_done boolean NOT NULL DEFAULT false,
  drill_done boolean NOT NULL DEFAULT false,
  output_done boolean NOT NULL DEFAULT false,
  rest_day_used boolean NOT NULL DEFAULT false,
  rest_reward_claimed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_lang, mission_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_missions_user_date
  ON public.daily_missions (user_id, target_lang, mission_date DESC);

ALTER TABLE public.daily_missions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own daily_missions" ON public.daily_missions;
CREATE POLICY "Users manage own daily_missions"
  ON public.daily_missions
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 4) New table: error_patterns (Indonesian L1 & TOEFL recurring mistake tracker)
CREATE TABLE IF NOT EXISTS public.error_patterns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_lang text NOT NULL DEFAULT 'English',
  grammar_tag text NOT NULL,
  source_module text NOT NULL DEFAULT 'general',
  mistake_count integer NOT NULL DEFAULT 1,
  last_example text NOT NULL DEFAULT '',
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_lang, grammar_tag)
);

CREATE INDEX IF NOT EXISTS idx_error_patterns_user_count
  ON public.error_patterns (user_id, target_lang, mistake_count DESC, last_seen_at DESC);

ALTER TABLE public.error_patterns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own error_patterns" ON public.error_patterns;
CREATE POLICY "Users manage own error_patterns"
  ON public.error_patterns
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
