-- =========================================================================
-- Duo-Review V2 — Fase 2 Migration (English-First, Personal / Small-Group)
-- Only 1 lightweight table: lesson_checkpoints (for 4-Step Guided Lesson resume).
-- Mini TOEFL Mock reuses the existing public.toefl_attempts table!
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.lesson_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_lang text NOT NULL DEFAULT 'English',
  lesson_key text NOT NULL,
  module_id text NOT NULL DEFAULT '',
  lesson_title text NOT NULL DEFAULT '',
  current_step integer NOT NULL DEFAULT 2 CHECK (current_step IN (2, 3)),
  slide_idx integer NOT NULL DEFAULT 0,
  quiz_idx integer NOT NULL DEFAULT 0,
  quiz_score integer NOT NULL DEFAULT 0,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_lang, lesson_key)
);

CREATE INDEX IF NOT EXISTS idx_lesson_checkpoints_user_updated
  ON public.lesson_checkpoints (user_id, target_lang, updated_at DESC);

ALTER TABLE public.lesson_checkpoints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own lesson_checkpoints" ON public.lesson_checkpoints;
CREATE POLICY "Users manage own lesson_checkpoints"
  ON public.lesson_checkpoints
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
