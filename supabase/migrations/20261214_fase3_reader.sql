-- =========================================================================
-- Duo-Review V2 — Fase 3 Migration (English-First, Personal / Small-Group)
-- Adds 2 lightweight tables for Contextual Micro-Reader:
--   1. public.dictionary_cache (shared lightweight cache across 1-5 users, no service key needed)
--   2. public.reading_passages (user's saved custom articles/texts)
-- =========================================================================

-- 1) Dictionary Cache (0 AI calls on repeated word lookups)
CREATE TABLE IF NOT EXISTS public.dictionary_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_lang text NOT NULL DEFAULT 'English',
  word_normalized text NOT NULL,
  lemma text NOT NULL DEFAULT '',
  pos text NOT NULL DEFAULT '',
  meaning_id text NOT NULL,
  ipa text NOT NULL DEFAULT '',
  sample_context text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_lang, word_normalized)
);

CREATE INDEX IF NOT EXISTS idx_dictionary_cache_lookup
  ON public.dictionary_cache (target_lang, word_normalized);

ALTER TABLE public.dictionary_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users read dictionary_cache" ON public.dictionary_cache;
CREATE POLICY "Authenticated users read dictionary_cache"
  ON public.dictionary_cache
  FOR SELECT TO authenticated
  USING ((select auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users insert dictionary_cache" ON public.dictionary_cache;
CREATE POLICY "Authenticated users insert dictionary_cache"
  ON public.dictionary_cache
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users update dictionary_cache" ON public.dictionary_cache;
CREATE POLICY "Authenticated users update dictionary_cache"
  ON public.dictionary_cache
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) IS NOT NULL)
  WITH CHECK ((select auth.uid()) IS NOT NULL);

-- 2) User Saved Reading Passages
CREATE TABLE IF NOT EXISTS public.reading_passages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_lang text NOT NULL DEFAULT 'English',
  level text NOT NULL DEFAULT 'B1',
  title text NOT NULL,
  body text NOT NULL,
  source_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reading_passages_user_updated
  ON public.reading_passages (user_id, target_lang, updated_at DESC);

ALTER TABLE public.reading_passages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own reading_passages" ON public.reading_passages;
CREATE POLICY "Users manage own reading_passages"
  ON public.reading_passages
  FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
