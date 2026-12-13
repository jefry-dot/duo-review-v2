import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { addDaysToDate, todayDateString } from '@/types/database';

export async function GET() {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const today = todayDateString();
  const weekAgo = addDaysToDate(today, -6);

  const [cardsRes, logsRes, sessionsRes, attemptsRes] = await Promise.all([
    supabase
      .from('vocab_cards')
      .select('id, word, meaning, ipa_phonetics, due_date, interval_days, reps, lapses, total_reviews')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang),
    supabase
      .from('review_logs')
      .select('review_date, is_correct')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .order('review_date', { ascending: false })
      .limit(1000),
    supabase
      .from('study_sessions')
      .select('study_date, active_seconds')
      .eq('user_id', user.id)
      .order('study_date', { ascending: false })
      .limit(60),
    supabase
      .from('toefl_attempts')
      .select('id, section, topic_tag, total_questions, correct_count, score_percent, estimated_score, time_spent_seconds, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  const cards = cardsRes.data || [];
  const logs = logsRes.data || [];
  const sessions = sessionsRes.data || [];
  const attempts = attemptsRes.data || [];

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

  // Daily streak
  const logDays = new Set(logs.map((l) => String(l.review_date).slice(0, 10)));
  let streak = 0;
  let cur = logDays.has(today) ? today : addDaysToDate(today, -1);
  while (logDays.has(cur)) {
    streak++;
    cur = addDaysToDate(cur, -1);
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

  const latestEstimatedScore =
    attempts.find((a) => a.estimated_score != null)?.estimated_score ?? null;

  return NextResponse.json({
    targetLang: profile.target_lang,
    cefrLevel: profile.cefr_level,
    toeflTrack: profile.toefl_track,
    totalWords: cards.length,
    dueToday: forecast[0].count,
    newWords: cards.filter((c) => (Number(c.total_reviews) || 0) === 0).length,
    learning: cards.filter(
      (c) => (Number(c.total_reviews) || 0) > 0 && (Number(c.interval_days) || 0) < 21
    ).length,
    mature: cards.filter((c) => (Number(c.interval_days) || 0) >= 21).length,
    reviewsToday: logs.filter((l) => String(l.review_date).slice(0, 10) === today)
      .length,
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
      sectionBreakdown,
      recentAttempts: attempts.slice(0, 10),
    },
  });
}
