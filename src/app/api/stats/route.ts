import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { fetchReviewLogsForStats } from '@/lib/review-stats';
import { calculateReadiness } from '@/lib/readiness-calculator';
import { getEnglishModulesForTrack } from '@/lib/curriculum/english-core';
import { addDaysToDate, resolveClientDate } from '@/types/database';

function describeAttemptScore(att: {
  section: string;
  estimated_score: number | null;
  ai_feedback_json?: Record<string, unknown> | null;
}): { display: string; context: string } | null {
  if (att.estimated_score == null) return null;
  const score = Number(att.estimated_score);
  const sec = String(att.section);
  const fb = (att.ai_feedback_json || {}) as { track?: string };

  if (sec === 'writing') {
    return { display: `${score} / 30`, context: 'TOEFL Writing' };
  }
  if (sec === 'speaking' || sec === 'shadowing') {
    return {
      display: `${score} / 30`,
      context: sec === 'shadowing' ? 'Shadowing' : 'TOEFL Speaking',
    };
  }
  if (sec === 'mock_ibt') {
    return { display: `~${score} / 120`, context: 'Mini Mock iBT' };
  }
  if (sec === 'mock_itp') {
    return { display: `~${score} / 677`, context: 'Mini Mock ITP' };
  }
  if (sec === 'placement') {
    if (fb.track === 'IBT' || score <= 120) {
      return { display: `~${score} / 120`, context: 'Placement iBT' };
    }
    return { display: `~${score} / 677`, context: 'Placement ITP' };
  }
  if (fb.track === 'IBT' || score <= 30) {
    return { display: `${score} / 30`, context: `TOEFL iBT (${sec})` };
  }
  return { display: `~${score} / 677`, context: `TOEFL ITP (${sec})` };
}

export async function GET(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const today = resolveClientDate(searchParams.get('date'));
  const weekAgo = addDaysToDate(today, -6);

  const [cardsRes, logStats, sessionsRes, attemptsRes, modulesRes, errorsRes] =
    await Promise.all([
      supabase
        .from('vocab_cards')
        .select('id, word, meaning, ipa_phonetics, due_date, interval_days, reps, lapses, total_reviews')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang),
      fetchReviewLogsForStats(supabase, user.id, profile.target_lang, today, true),
      supabase
        .from('study_sessions')
        .select('study_date, active_seconds')
        .eq('user_id', user.id)
        .order('study_date', { ascending: false }),
      supabase
        .from('toefl_attempts')
        .select('id, section, topic_tag, total_questions, correct_count, score_percent, estimated_score, time_spent_seconds, ai_feedback_json, created_at')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('module_progress')
        .select('module_id, completed')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang),
      supabase
        .from('error_patterns')
        .select('id, grammar_tag, source_module, mistake_count, last_example, last_seen_at')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .order('mistake_count', { ascending: false })
        .order('last_seen_at', { ascending: false })
        .limit(8),
    ]);

  const cards = cardsRes.data || [];
  const { logs, streak, reviewsToday } = logStats;
  const sessions = sessionsRes.data || [];
  const attempts = attemptsRes.data || [];
  const modules = modulesRes.data || [];
  const errorPatterns = errorsRes.error ? [] : errorsRes.data || [];

  // 7-day due forecast
  const forecast = [];
  for (let i = 0; i < 7; i++) {
    const d = addDaysToDate(today, i);
    forecast.push({
      date: d,
      count: cards.filter((c) => {
        const due = String(c.due_date).slice(0, 10);
        return i === 0 ? due <= d : due === d;
      }).length,
    });
  }

  const recentLogs = logs.filter(
    (l) => String(l.review_date).slice(0, 10) >= weekAgo
  );
  const accuracy7d = recentLogs.length
    ? Math.round(
        (recentLogs.filter((l) => l.is_correct).length / recentLogs.length) * 100
      )
    : null;

  let todaySeconds = 0;
  let totalSeconds = 0;
  for (const s of sessions) {
    const sec = Number(s.active_seconds) || 0;
    totalSeconds += sec;
    if (String(s.study_date).slice(0, 10) === today) {
      todaySeconds = sec;
    }
  }

  // Aggregate TOEFL / Speaking / Writing section accuracy for weakness chart
  const sectionMap = new Map<
    string,
    { sumPct: number; count: number; latestEst: number | null }
  >();
  for (const att of attempts) {
    const sec = String(att.section);
    const pct = att.score_percent != null ? Number(att.score_percent) : null;
    if (pct === null) continue;
    const prev = sectionMap.get(sec) || { sumPct: 0, count: 0, latestEst: null };
    prev.sumPct += pct;
    prev.count += 1;
    if (prev.latestEst === null && att.estimated_score != null) {
      prev.latestEst = Number(att.estimated_score);
    }
    sectionMap.set(sec, prev);
  }

  const sectionBreakdown = Array.from(sectionMap.entries())
    .map(([section, v]) => ({
      section,
      avgPercent: Math.round(v.sumPct / v.count),
      attempts: v.count,
      latestEstimatedScore: v.latestEst,
    }))
    .sort((a, b) => a.avgPercent - b.avgPercent);

  const latestScoredAttempt = attempts.find((a) => a.estimated_score != null) || null;
  const latestEstimatedScore = latestScoredAttempt?.estimated_score ?? null;
  const latestEstimatedMeta = latestScoredAttempt
    ? describeAttemptScore({
        section: String(latestScoredAttempt.section),
        estimated_score: latestScoredAttempt.estimated_score,
        ai_feedback_json: latestScoredAttempt.ai_feedback_json as Record<string, unknown> | null,
      })
    : null;

  const matureCount = cards.filter((c) => (Number(c.interval_days) || 0) >= 21).length;
  const learningCount = cards.filter(
    (c) => (Number(c.total_reviews) || 0) > 0 && (Number(c.interval_days) || 0) < 21
  ).length;
  const totalLapses = cards.reduce((s, c) => s + (Number(c.lapses) || 0), 0);
  const activeDaysSet = new Set<string>();
  for (const s of sessions) {
    const d = String(s.study_date || '').slice(0, 10);
    if (d >= weekAgo && d <= today && (Number(s.active_seconds) || 0) >= 60) {
      activeDaysSet.add(d);
    }
  }
  for (const l of recentLogs) {
    activeDaysSet.add(String(l.review_date || '').slice(0, 10));
  }
  const activeCurriculum = getEnglishModulesForTrack(profile.learning_track);
  const completedModSet = new Set(
    modules.filter((m) => m.completed).map((m) => String(m.module_id))
  );
  const completedModules = activeCurriculum.filter((m) =>
    completedModSet.has(m.id)
  ).length;
  const recentAttemptPercents = attempts
    .slice(0, 10)
    .map((a) => (a.score_percent != null ? Number(a.score_percent) : null))
    .filter((v): v is number => v !== null);

  const readiness = calculateReadiness({
    totalWords: cards.length,
    matureWords: matureCount,
    learningWords: learningCount,
    totalLapses,
    completedModules,
    totalModules: activeCurriculum.length,
    accuracy7d,
    recentAttemptPercents,
    activeDaysLast7: activeDaysSet.size,
    todaySeconds,
    dailyGoalMinutes: profile.daily_goal_minutes,
    targetDate: profile.target_date ?? null,
    today,
  });

  return NextResponse.json({
    targetLang: profile.target_lang,
    cefrLevel: profile.cefr_level,
    toeflTrack: profile.toefl_track,
    learningTrack: profile.learning_track ?? null,
    targetScore: profile.target_score ?? null,
    targetDate: profile.target_date ?? null,
    readiness,
    errorPatterns,
    totalWords: cards.length,
    dueToday: forecast[0].count,
    newWords: cards.filter((c) => (Number(c.total_reviews) || 0) === 0).length,
    learning: cards.filter(
      (c) => (Number(c.total_reviews) || 0) > 0 && (Number(c.interval_days) || 0) < 21
    ).length,
    mature: cards.filter((c) => (Number(c.interval_days) || 0) >= 21).length,
    reviewsToday,
    accuracy7d,
    streak,
    todaySeconds,
    totalSeconds,
    forecast,
    hardest: cards
      .filter((c) => (Number(c.lapses) || 0) > 0)
      .sort((a, b) => (Number(b.lapses) || 0) - (Number(a.lapses) || 0))
      .slice(0, 6)
      .map((c) => ({
        word: c.word,
        meaning: c.meaning,
        ipa: c.ipa_phonetics,
        lapses: c.lapses,
      })),
    toeflSummary: {
      totalAttempts: attempts.length,
      latestEstimatedScore,
      latestEstimatedDisplay: latestEstimatedMeta?.display ?? null,
      latestEstimatedContext: latestEstimatedMeta?.context ?? null,
      sectionBreakdown,
      recentAttempts: attempts.slice(0, 10),
    },
  });
}
