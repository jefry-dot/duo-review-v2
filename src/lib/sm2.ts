import type { QuestionType } from '@/types/database';

export const STAGE_TYPES: QuestionType[] = [
  'mc_meaning',
  'assemble',
  'listen',
  'cloze',
  'translate',
];

export const MC_TYPES: QuestionType[] = ['mc_meaning', 'mc_reverse'];
export const WORD_BANK_TYPES: QuestionType[] = ['assemble', 'translate', 'listen'];

export interface Sm2CardInput {
  reps?: number | null;
  ef?: number | null;
  interval_days?: number | null;
  interval?: number | null;
  lapses?: number | null;
}

export interface Sm2Result {
  reps: number;
  ef: number;
  interval: number;
  lapses: number;
}

/**
 * SuperMemo SM-2 algorithm with smooth progressive-level drops and optional holdLevel.
 * Grade values: 1 = Lupa/Salah, 3 = Susah, 4 = Oke, 5 = Gampang
 */
export function calculateSM2(
  card: Sm2CardInput,
  gradeInput: number,
  options?: { holdLevel?: boolean }
): Sm2Result {
  let reps = Number(card.reps) || 0;
  let ef = Number(card.ef) || 2.5;
  let interval = Number(card.interval_days ?? card.interval) || 0;
  let lapses = Number(card.lapses) || 0;
  const grade = Number(gradeInput);

  if (grade < 3) {
    // Smooth 1-step drop at higher levels instead of resetting all the way to Lv 1
    reps = reps >= 3 ? Math.max(1, reps - 1) : 0;
    interval = 1;
    lapses += 1;
  } else if (options?.holdLevel) {
    // Answered correctly using Word Bank Help on Lv 5–6: keep reps at current level
    interval = Math.max(1, Math.min(interval || 1, 3));
  } else {
    if (reps === 0) {
      interval = grade === 5 ? 3 : 1;
    } else if (reps === 1) {
      interval = grade === 3 ? 2 : grade === 5 ? 6 : 3;
    } else {
      const multiplier = grade === 3 ? 1.2 : grade === 5 ? ef * 1.3 : ef;
      interval = Math.max(interval + 1, Math.round(interval * multiplier));
    }
    reps += 1;
  }

  ef = Math.max(1.3, ef + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));

  return {
    reps,
    ef: Math.round(ef * 100) / 100,
    interval: Math.min(interval, 365),
    lapses,
  };
}

export function getIntervalPreview(
  card: Sm2CardInput
): Record<1 | 3 | 4 | 5, number> {
  return {
    1: calculateSM2(card, 1).interval,
    3: calculateSM2(card, 3).interval,
    4: calculateSM2(card, 4).interval,
    5: calculateSM2(card, 5).interval,
  };
}

export function getDifficultyLevel(repetitions: number): 1 | 2 | 3 | 4 | 5 | 6 {
  const r = Math.max(0, Number(repetitions) || 0);
  if (r >= 5) return 6;
  return (r + 1) as 1 | 2 | 3 | 4 | 5;
}

export function getStageType(repetitions: number): QuestionType {
  const reps = Math.max(0, Number(repetitions) || 0);
  return STAGE_TYPES[Math.min(reps, STAGE_TYPES.length - 1)];
}

export function normText(s: string | null | undefined): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[.,!?;:"'`’¿¡。、！？「」]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => [
    i,
    ...new Array<number>(n).fill(0),
  ]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

export function shuffleArray<T>(arr: readonly T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function uniqueArray<T>(arr: readonly T[]): T[] {
  return Array.from(new Set(arr));
}

export interface RescueCardInput {
  id: string;
  due_date: string;
  interval_days: number;
  ef: number;
  lapses: number;
  reps: number;
  total_reviews?: number;
}

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const a = new Date(`${fromYmd.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toYmd.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

/**
 * Deterministic priority score for 5-Minute Rescue Mode.
 * Prioritizes: high lapses (fragile memory), low EF, and longer overdue duration,
 * while giving slightly higher urgency to learning/short-interval cards about to decay.
 */
export function computeCardPriorityScore(
  card: RescueCardInput,
  today: string
): number {
  const overdueDays = Math.max(0, daysBetweenYmd(card.due_date, today));
  const lapses = Math.max(0, Number(card.lapses) || 0);
  const ef = Number(card.ef) || 2.5;
  const interval = Math.max(0, Number(card.interval_days) || 0);

  const lapseScore = lapses * 22;
  const overdueScore = Math.min(45, overdueDays * 6);
  const fragilityScore = Math.max(0, (2.6 - ef) * 28);
  const shortIntervalBoost = interval > 0 && interval <= 7 ? 12 : 0;

  return Math.round(lapseScore + overdueScore + fragilityScore + shortIntervalBoost);
}

/**
 * Memory Decay Radar (0 AI calls):
 * - critical: overdue by >= 1 day OR due today with lapses >= 2 / EF <= 1.8
 * - fading: due today (normal) OR due tomorrow with short interval (< 14 days)
 * - stable: scheduled > 1 day ahead (or mature cards not yet overdue)
 */
export function computeMemoryRadar(
  cards: RescueCardInput[],
  today: string
): {
  stable: number;
  fading: number;
  critical: number;
  overdueCount: number;
  rescueRecommended: boolean;
} {
  let stable = 0;
  let fading = 0;
  let critical = 0;
  let overdueCount = 0;
  let dueToday = 0;

  for (const c of cards) {
    const due = String(c.due_date || today).slice(0, 10);
    const diff = daysBetweenYmd(today, due); // negative = overdue, 0 = today, +1 = tomorrow
    const lapses = Number(c.lapses) || 0;
    const ef = Number(c.ef) || 2.5;
    const interval = Number(c.interval_days) || 0;

    if (diff <= 0) dueToday += 1;
    if (diff < 0) {
      overdueCount += 1;
      critical += 1;
    } else if (diff === 0) {
      if (lapses >= 2 || ef <= 1.8) critical += 1;
      else fading += 1;
    } else if (diff === 1 && interval < 14) {
      fading += 1;
    } else {
      stable += 1;
    }
  }

  return {
    stable,
    fading,
    critical,
    overdueCount,
    rescueRecommended: dueToday >= 20 || overdueCount >= 10,
  };
}

/**
 * Soft Reschedule planner:
 * Keeps top `keepCount` priority cards due today and gently spreads the remaining
 * backlog across +1..+4 days so the learner recovers momentum without breaking SM-2 reps/ef.
 */
export function buildSoftReschedulePlan(
  dueCards: RescueCardInput[],
  today: string,
  keepCount = 12
): Array<{ id: string; nextDueDate: string }> {
  if (dueCards.length <= keepCount) return [];

  const ranked = dueCards
    .slice()
    .sort(
      (a, b) =>
        computeCardPriorityScore(b, today) - computeCardPriorityScore(a, today)
    );

  const toDefer = ranked.slice(keepCount);
  const spreadDays = toDefer.length > 36 ? 4 : toDefer.length > 18 ? 3 : 2;

  const baseMs = new Date(`${today.slice(0, 10)}T00:00:00Z`).getTime();
  return toDefer.map((card, idx) => {
    const offsetDays = (idx % spreadDays) + 1;
    const nextIso = new Date(baseMs + offsetDays * 86400000)
      .toISOString()
      .slice(0, 10);
    return { id: card.id, nextDueDate: nextIso };
  });
}
