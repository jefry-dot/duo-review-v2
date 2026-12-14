import type { ReadinessResult } from '@/types/database';

export interface ReadinessInput {
  totalWords: number;
  matureWords: number;
  learningWords: number;
  totalLapses: number;
  completedModules: number;
  totalModules: number;
  accuracy7d: number | null;
  recentAttemptPercents: number[];
  activeDaysLast7: number;
  todaySeconds: number;
  dailyGoalMinutes: number;
  targetDate?: string | null;
  today: string;
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function diffDays(fromYmd: string, toYmd: string): number | null {
  if (!fromYmd || !toYmd) return null;
  const a = new Date(`${fromYmd.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toYmd.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

/**
 * Deterministic 0-100% Readiness Index (0 AI calls).
 * Combines 4 real signals:
 *  - Memory (30%): SM-2 deck depth & maturity ratio
 *  - Curriculum (25%): Guided module completion
 *  - Accuracy (25%): 7-day review accuracy + TOEFL/Speaking attempt scores
 *  - Consistency (20%): active study days in the last 7 days + today's goal progress
 */
export function calculateReadiness(input: ReadinessInput): ReadinessResult {
  // 1. Memory score (0-100)
  // Rewards building at least 60 cards and maturing them with low lapse density
  const deckScale = Math.min(1, input.totalWords / 60);
  const matureRatio =
    input.totalWords > 0
      ? (input.matureWords + input.learningWords * 0.45) / input.totalWords
      : 0;
  const lapsePenalty =
    input.totalWords > 0
      ? Math.min(20, (input.totalLapses / Math.max(10, input.totalWords)) * 12)
      : 0;
  const memory = clamp(deckScale * 40 + matureRatio * 60 - lapsePenalty);

  // 2. Curriculum score (0-100)
  const totalMods = Math.max(1, input.totalModules);
  const curriculum = clamp((input.completedModules / totalMods) * 100);

  // 3. Accuracy score (0-100)
  const attemptAvg =
    input.recentAttemptPercents.length > 0
      ? input.recentAttemptPercents.reduce((s, v) => s + v, 0) /
        input.recentAttemptPercents.length
      : null;

  let accuracy = 0;
  if (input.accuracy7d !== null && attemptAvg !== null) {
    accuracy = clamp(input.accuracy7d * 0.45 + attemptAvg * 0.55);
  } else if (attemptAvg !== null) {
    accuracy = clamp(attemptAvg);
  } else if (input.accuracy7d !== null) {
    accuracy = clamp(input.accuracy7d);
  }

  // 4. Consistency score (0-100)
  const daysScore = Math.min(1, input.activeDaysLast7 / 5) * 75;
  const goalSec = Math.max(300, (input.dailyGoalMinutes || 15) * 60);
  const todayScore = Math.min(1, input.todaySeconds / goalSec) * 25;
  const consistency = clamp(daysScore + todayScore);

  const overall = clamp(
    memory * 0.3 + curriculum * 0.25 + accuracy * 0.25 + consistency * 0.2
  );

  let statusLabel = 'Pondasi Awal';
  if (overall >= 82) statusLabel = 'Siap Tempur';
  else if (overall >= 60) statusLabel = 'Progres Kuat';
  else if (overall >= 35) statusLabel = 'Mulai Terbentuk';

  const daysRemaining = input.targetDate
    ? diffDays(input.today, input.targetDate)
    : null;

  return {
    overall,
    statusLabel,
    daysRemaining,
    components: {
      memory,
      curriculum,
      accuracy,
      consistency,
    },
  };
}
