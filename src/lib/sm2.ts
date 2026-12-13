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
 * SuperMemo SM-2 algorithm ported cleanly from Duo-Review V1 (SpacedRepetition.gs).
 * Grade values: 1 = Lupa/Salah, 3 = Susah, 4 = Oke, 5 = Gampang
 */
export function calculateSM2(card: Sm2CardInput, gradeInput: number): Sm2Result {
  let reps = Number(card.reps) || 0;
  let ef = Number(card.ef) || 2.5;
  let interval = Number(card.interval_days ?? card.interval) || 0;
  let lapses = Number(card.lapses) || 0;
  const grade = Number(gradeInput);

  if (grade < 3) {
    reps = 0;
    interval = 1;
    lapses += 1;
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
