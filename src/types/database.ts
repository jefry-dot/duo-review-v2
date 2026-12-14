export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
export type ToeflTrack = 'ITP' | 'IBT';

export interface UserProfile {
  id: string;
  username: string;
  email?: string;
  target_lang: string;
  native_lang: string;
  cefr_level: CefrLevel;
  toefl_track: ToeflTrack;
  daily_goal_minutes: number;
  created_at?: string;
  updated_at?: string;
}

export interface VocabCard {
  id: string;
  user_id: string;
  target_lang: string;
  word: string;
  meaning: string;
  ipa_phonetics: string;
  example: string;
  example_translation: string;
  unit: string;
  notes: string;
  reps: number;
  ef: number;
  interval_days: number;
  due_date: string;
  last_review: string | null;
  lapses: number;
  total_reviews: number;
  correct_count: number;
  created_at: string;
}

export type QuestionType =
  | 'mc_meaning'
  | 'mc_reverse'
  | 'assemble'
  | 'listen'
  | 'cloze'
  | 'translate'
  | 'type_word';

export interface ReviewQuestion {
  id: string;
  word: string;
  meaning: string;
  ipa_phonetics?: string;
  example: string;
  exampleTr: string;
  notes: string;
  reps: number;
  interval: number;
  preview: Record<1 | 3 | 4 | 5, number>;
  type: QuestionType;
  prompt: string;
  audio: string;
  sentence: string;
  hint: string;
  options: string[];
  tokens: string[];
  answer: string;
  explanation: string;
  ai: boolean;
  cached?: boolean;
  practice?: boolean;
  retry?: boolean;
}

export interface ToeflAttempt {
  id: string;
  user_id: string;
  target_lang: string;
  section: string;
  topic_tag: string;
  total_questions: number;
  correct_count: number;
  score_percent: number | null;
  estimated_score: number | null;
  time_spent_seconds: number;
  ai_feedback_json: Record<string, unknown>;
  created_at: string;
}

export interface ModuleProgress {
  id: string;
  user_id: string;
  target_lang: string;
  module_id: string;
  completed: boolean;
  quiz_passed: boolean;
  best_score: number;
  updated_at: string;
}

export interface CoachMessageContent {
  text?: string;
  targetText?: string;
  reading?: string;
  translation?: string;
  tip?: string;
  quickReplies?: string[];
}

export interface CoachMessageRow {
  id: string;
  user_id: string;
  target_lang: string;
  role: 'user' | 'assistant';
  content_json: CoachMessageContent;
  created_at: string;
}

export const LANGS_VOICE: Record<string, string> = {
  English: 'en-US',
  Russian: 'ru-RU',
  German: 'de-DE',
  Japanese: 'ja-JP',
  Korean: 'ko-KR',
  Spanish: 'es-ES',
  French: 'fr-FR',
  Italian: 'it-IT',
  Portuguese: 'pt-BR',
  'Mandarin Chinese': 'zh-CN',
  Arabic: 'ar-SA',
  Dutch: 'nl-NL',
  Turkish: 'tr-TR',
  Hindi: 'hi-IN',
};

export const SUPPORTED_LANGUAGES = Object.keys(LANGS_VOICE);
export const CEFR_LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
export const TOEFL_TRACKS: ToeflTrack[] = ['ITP', 'IBT'];

export function todayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveClientDate(raw: unknown): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  return todayDateString();
}

export function toLocalDateString(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return String(isoTimestamp).slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToDate(dateStr: string, days: number): string {
  const base = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function formatStudyDuration(sec: number, compact = false): string {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const s = safe % 60;

  if (compact) {
    if (hrs > 0) return `${hrs}j ${String(mins).padStart(2, '0')}m`;
    return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  if (hrs > 0) return `${hrs} jam ${mins} mnt`;
  if (mins > 0) return `${mins} mnt ${s} dtk`;
  return `${s} detik`;
}

export function formatDaysLabel(d: number): string {
  const days = Number(d);
  if (days <= 1) return 'besok';
  if (days >= 60) return `${Math.round(days / 30)} bln`;
  return `${days} hari`;
}
