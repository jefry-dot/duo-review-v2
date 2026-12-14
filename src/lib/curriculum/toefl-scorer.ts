import type {
  ToeflMockScoreSummary,
  ToeflMockSectionScore,
  ToeflTrack,
} from '@/types/database';

export interface MockAnswerRecord {
  section: string;
  skillTag: string;
  isCorrect: boolean;
}

/**
 * Deterministic TOEFL ITP (310–677) / iBT (0–120) scaled score estimator
 * + Top-3 Weakest Sub-Skills detector (0 AI calls).
 */
export function evaluateToeflMiniMock(
  records: MockAnswerRecord[],
  track: ToeflTrack
): ToeflMockScoreSummary {
  const totalQuestions = Math.max(1, records.length);
  const totalCorrect = records.filter((r) => r.isCorrect).length;
  const overallPercent = Math.round((totalCorrect / totalQuestions) * 100);

  // Per-section breakdown
  const secMap = new Map<string, { correct: number; total: number }>();
  const skillMap = new Map<string, { missed: number; total: number }>();

  for (const r of records) {
    const sec = String(r.section || 'structure').toLowerCase();
    const sPrev = secMap.get(sec) || { correct: 0, total: 0 };
    sPrev.total += 1;
    if (r.isCorrect) sPrev.correct += 1;
    secMap.set(sec, sPrev);

    const skill = String(r.skillTag || sec).trim() || sec;
    const kPrev = skillMap.get(skill) || { missed: 0, total: 0 };
    kPrev.total += 1;
    if (!r.isCorrect) kPrev.missed += 1;
    skillMap.set(skill, kPrev);
  }

  const sectionScores: ToeflMockSectionScore[] = Array.from(secMap.entries()).map(
    ([section, v]) => ({
      section,
      correct: v.correct,
      total: v.total,
      percent: Math.round((v.correct / Math.max(1, v.total)) * 100),
    })
  );

  // Convert overall accuracy into realistic TOEFL ITP or iBT band
  // ITP uses slightly curved mapping (310..677); iBT maps 0..120
  let estimatedScore: number;
  let scoreScaleLabel: string;
  if (track === 'IBT') {
    estimatedScore = Math.min(120, Math.max(0, Math.round((overallPercent / 100) * 120)));
    scoreScaleLabel = `~${estimatedScore} / 120 (TOEFL iBT)`;
  } else {
    // Non-linear gentle curve closer to official ITP section scaling
    const ratio = overallPercent / 100;
    const curved = 310 + Math.round(Math.pow(ratio, 0.92) * 367);
    estimatedScore = Math.min(677, Math.max(310, curved));
    scoreScaleLabel = `~${estimatedScore} / 677 (TOEFL ITP)`;
  }

  const weakestSkills = Array.from(skillMap.entries())
    .map(([skillTag, v]) => ({
      skillTag,
      missed: v.missed,
      total: v.total,
      accuracy: Math.round(((v.total - v.missed) / Math.max(1, v.total)) * 100),
    }))
    .filter((s) => s.missed > 0)
    .sort((a, b) => b.missed - a.missed || a.accuracy - b.accuracy)
    .slice(0, 3);

  let nextActionTip =
    'Performa sangat solid! Pertahankan dengan 1 sesi Writing/Speaking aktif agar skor siap ujian.';
  if (weakestSkills.length > 0) {
    const topNames = weakestSkills.map((w) => w.skillTag).join(', ');
    nextActionTip = `Prioritas tercepat menaikkan skor minggu ini: perbaiki ${topNames}. Simpan kata/pola jebakannya ke SM-2 Review lalu ulangi drill khusus bagian tersebut.`;
  }

  return {
    track,
    totalCorrect,
    totalQuestions,
    overallPercent,
    estimatedScore,
    scoreScaleLabel,
    sectionScores,
    weakestSkills,
    nextActionTip,
  };
}
