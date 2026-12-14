import { SUPPORTED_LANGUAGES } from '@/types/database';

/**
 * English-First feature flag.
 * Set NEXT_PUBLIC_ENABLE_MULTILANG=true in .env.local to re-enable Russian
 * and other languages for V3 without any database migration.
 */
export const ENABLE_MULTILANG =
  process.env.NEXT_PUBLIC_ENABLE_MULTILANG === 'true';

export const DEFAULT_TARGET_LANG = 'English' as const;

/**
 * Resolves the effective target_lang respecting ENABLE_MULTILANG.
 * When English-First mode is active, all queries and sessions stay scoped to 'English'
 * while preserving any existing multi-language rows in Supabase intact.
 */
export function resolveActiveTargetLang(raw?: string | null): string {
  if (!ENABLE_MULTILANG) {
    return DEFAULT_TARGET_LANG;
  }
  const trimmed = String(raw || '').trim();
  if (trimmed && SUPPORTED_LANGUAGES.includes(trimmed)) {
    return trimmed;
  }
  return DEFAULT_TARGET_LANG;
}

export function getAllowedLanguages(): string[] {
  return ENABLE_MULTILANG ? SUPPORTED_LANGUAGES : [DEFAULT_TARGET_LANG];
}
