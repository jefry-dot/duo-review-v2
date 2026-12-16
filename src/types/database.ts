export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
export type ToeflTrack = 'ITP' | 'IBT';
export type LearningTrack = 'general' | 'toefl' | 'both';

export interface UserProfile {
  id: string;
  username: string;
  email?: string;
  target_lang: string;
  native_lang: string;
  cefr_level: CefrLevel;
  toefl_track: ToeflTrack;
  daily_goal_minutes: number;
  learning_track?: LearningTrack | null;
  target_score?: number | null;
  target_date?: string | null;
  rest_tokens?: number;
  perfect_days_streak?: number;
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
  source_module?: string;
  grammar_tag?: string;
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
  difficultyLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  contextSentence?: string;
  fallbackTokens?: string[];
  comboWord?: string;
  grammarTag?: string;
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
export const LEARNING_TRACKS: LearningTrack[] = ['general', 'toefl', 'both'];

export interface DailyMissionRow {
  id: string;
  user_id: string;
  target_lang: string;
  mission_date: string;
  review_done: boolean;
  drill_done: boolean;
  output_done: boolean;
  rest_day_used: boolean;
  rest_reward_claimed?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ErrorPatternRow {
  id: string;
  user_id: string;
  target_lang: string;
  grammar_tag: string;
  source_module: string;
  mistake_count: number;
  last_example: string;
  last_seen_at: string;
}

export interface SuggestedVocabCard {
  word: string;
  meaning: string;
  ipa?: string;
  example?: string;
  exampleTranslation?: string;
  notes?: string;
  grammarTag?: string;
}

export interface ReadinessResult {
  overall: number;
  statusLabel: string;
  daysRemaining: number | null;
  components: {
    memory: number;
    curriculum: number;
    accuracy: number;
    consistency: number;
  };
}


export interface LessonCheckpointRow {
  id: string;
  user_id: string;
  target_lang: string;
  lesson_key: string;
  module_id: string;
  lesson_title: string;
  current_step: 2 | 3;
  slide_idx: number;
  quiz_idx: number;
  quiz_score: number;
  payload_json: Record<string, unknown>;
  updated_at: string;
}

export interface MemoryRadarSummary {
  stable: number;
  fading: number;
  critical: number;
  overdueCount: number;
  rescueRecommended: boolean;
}

export interface ToeflMockQuestion {
  id: string;
  section: 'structure' | 'error' | 'vocab' | 'reading';
  skillTag: string;
  passageSnippet?: string;
  question: string;
  options: string[];
  answer: string;
  trick: string;
  vocabToSave?: {
    word: string;
    ipa?: string;
    meaning: string;
    example?: string;
    notes?: string;
  } | null;
}

export interface ToeflMockSectionScore {
  section: string;
  correct: number;
  total: number;
  percent: number;
}

export interface ToeflMockScoreSummary {
  track: ToeflTrack;
  totalCorrect: number;
  totalQuestions: number;
  overallPercent: number;
  estimatedScore: number;
  scoreScaleLabel: string;
  sectionScores: ToeflMockSectionScore[];
  weakestSkills: Array<{
    skillTag: string;
    missed: number;
    total: number;
    accuracy: number;
  }>;
  nextActionTip: string;
}


export interface DictionaryCacheRow {
  id: string;
  target_lang: string;
  word_normalized: string;
  lemma: string;
  pos: string;
  meaning_id: string;
  ipa: string;
  sample_context: string;
  notes: string;
  created_at: string;
}

export interface ReaderLookupResult {
  word: string;
  wordNormalized: string;
  lemma: string;
  pos: string;
  ipa: string;
  meaningId: string;
  contextualMeaning: string;
  sentenceTranslation: string;
  notes: string;
  cached: boolean;
}

export interface ReadingPassageRow {
  id: string;
  user_id: string;
  target_lang: string;
  level: string;
  title: string;
  body: string;
  source_note: string;
  created_at: string;
  updated_at: string;
}

export type DuolingoSourceType = 'images' | 'pdf' | 'mixed';

export interface DuolingoPattern {
  pattern: string;
  exampleFromSs: string;
  indoNote: string;
}

export interface DuolingoMistake {
  wrongText: string;
  correctText: string;
  reason: string;
  grammarTag: string;
  priorityWord: string;
}

export interface DuolingoExtractedWord {
  word: string;
  meaning: string;
  ipa: string;
  example: string;
  exampleTranslation: string;
  grammarTag: string;
  notes: string;
  fromMistake: boolean;
  autoSelected: boolean;
  // Diisi oleh server saat cek anti-duplikat:
  alreadyExists?: boolean;
  existingCardId?: string;
  existingStatus?: 'new' | 'learning' | 'mastered';
}

export interface DuolingoScanResult {
  isEmptyMaterial?: boolean;
  emptyReason?: string;
  summaryTitle: string;
  activitySummary: string;
  estimatedLevel: string;
  topics: string[];
  patterns: DuolingoPattern[];
  mistakesDetected: DuolingoMistake[];
  words: DuolingoExtractedWord[];
  sourceType: DuolingoSourceType;
  pageCount: number;
}

export interface DuolingoSavedWordRef {
  cardId?: string;
  word: string;
  meaning: string;
  fromMistake?: boolean;
  // Diisi dinamis oleh GET /api/duolingo/logs?id=...:
  currentStatus?: 'new' | 'learning' | 'mastered';
}

export interface DuolingoLog {
  id: string;
  user_id: string;
  target_lang: string;
  log_date: string;
  source_type: DuolingoSourceType;
  page_count: number;
  summary_title: string;
  activity_summary: string;
  estimated_level: string;
  topics_json: string[];
  patterns_json: DuolingoPattern[];
  mistakes_json: DuolingoMistake[];
  words_saved_count: number;
  saved_words_json: DuolingoSavedWordRef[];
  created_at: string;
}

export type TranslateThreadMode = 'translate' | 'dialog';

export interface TranslateVariation {
  style: string;
  english: string;
  indonesian: string;
}

export interface TranslateKeyPhrase {
  phrase: string;
  meaning: string;
  ipa: string;
}

export interface TranslateDialogReply {
  english: string;
  indonesian: string;
}

export interface TranslateAssistantReply {
  mode?: TranslateThreadMode;
  inputMode: 'indo_to_en' | 'en_polish';
  naturalEnglish: string;
  indonesianMeaning: string;
  ipa: string;
  shortNote: string;
  grammarTag: string;
  variations: TranslateVariation[];
  keyPhrases: TranslateKeyPhrase[];
  selectedEnglish?: string;
  correctionTip?: string;
  partnerReply?: TranslateDialogReply;
  isClosing?: boolean;
}

export interface TranslateChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  reply?: TranslateAssistantReply;
  created_at: string;
}

export interface TranslateThreadSummary {
  id: string;
  mode: TranslateThreadMode;
  title: string;
  updatedAt: string;
  promptCount: number;
}

export function isSentenceCard(
  input: Pick<VocabCard, 'word'> | string
): boolean {
  const text = (
    typeof input === 'string' ? input : String(input.word || '')
  ).trim();
  if (!text) return false;
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  return wordCount >= 4 || /[.!?]$/.test(text);
}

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
