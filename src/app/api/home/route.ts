import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import { fetchReviewLogsForStats } from '@/lib/review-stats';
import { calculateReadiness } from '@/lib/readiness-calculator';
import { isoToLocalDate, syncTodayMission } from '@/lib/missions';
import { getStarterDeckById, STARTER_DECKS } from '@/lib/curriculum/starter-decks';
import { getEnglishModulesForTrack } from '@/lib/curriculum/english-core';
import {
  addDaysToDate,
  CEFR_LEVELS,
  LEARNING_TRACKS,
  resolveClientDate,
  TOEFL_TRACKS,
  type CefrLevel,
  type ErrorPatternRow,
  type LearningTrack,
  type ToeflTrack,
} from '@/types/database';

const DRILL_SECTIONS = new Set([
  'structure',
  'error',
  'vocab',
  'reading',
  'listening',
  'placement',
  'mock_itp',
  'mock_ibt',
]);
const OUTPUT_SECTIONS = new Set(['writing', 'speaking', 'shadowing']);

export async function GET(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const today = resolveClientDate(searchParams.get('date'));
  const rawTz = Number(searchParams.get('tz'));
  const tzOffset = Number.isFinite(rawTz) ? rawTz : -420; // Default WIB (UTC+7)
  const weekAgo = addDaysToDate(today, -6);

  const [cardsRes, logStats, sessionsRes, attemptsRes, modulesRes, errorsRes] =
    await Promise.all([
      supabase
        .from('vocab_cards')
        .select('id, word, unit, due_date, interval_days, lapses, total_reviews')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang),
      fetchReviewLogsForStats(supabase, user.id, profile.target_lang, today, true),
      supabase
        .from('study_sessions')
        .select('study_date, active_seconds')
        .eq('user_id', user.id)
        .order('study_date', { ascending: false })
        .limit(60),
      supabase
        .from('toefl_attempts')
        .select('id, section, topic_tag, score_percent, estimated_score, created_at')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('module_progress')
        .select('module_id, completed, quiz_passed, best_score, updated_at')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang),
      supabase
        .from('error_patterns')
        .select('id, grammar_tag, source_module, mistake_count, last_example, last_seen_at')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .order('mistake_count', { ascending: false })
        .order('last_seen_at', { ascending: false })
        .limit(5),
    ]);

  const cards = cardsRes.data || [];
  const { logs, streak, reviewsToday } = logStats;
  const sessions = sessionsRes.data || [];
  const attempts = attemptsRes.data || [];
  const modules = modulesRes.data || [];
  const errorPatterns = (errorsRes.error ? [] : errorsRes.data || []) as ErrorPatternRow[];

  const totalWords = cards.length;
  let dueToday = 0;
  let overdueCount = 0;
  let mature = 0;
  let learning = 0;
  let totalLapses = 0;
  const existingUnits = new Set<string>();

  for (const c of cards) {
    const due = String(c.due_date || '').slice(0, 10);
    if (due <= today) dueToday += 1;
    if (due < today) overdueCount += 1;
    const interval = Number(c.interval_days) || 0;
    const totalRev = Number(c.total_reviews) || 0;
    if (interval >= 21) mature += 1;
    else if (totalRev > 0) learning += 1;
    totalLapses += Number(c.lapses) || 0;
    if (c.unit) existingUnits.add(String(c.unit));
  }

  // Study time & active days in last 7 days
  let todaySeconds = 0;
  const activeDaysSet = new Set<string>();
  for (const s of sessions) {
    const d = String(s.study_date || '').slice(0, 10);
    const sec = Number(s.active_seconds) || 0;
    if (d === today) todaySeconds = sec;
    if (d >= weekAgo && d <= today && sec >= 60) {
      activeDaysSet.add(d);
    }
  }
  for (const l of logs) {
    const d = String(l.review_date || '').slice(0, 10);
    if (d >= weekAgo && d <= today) activeDaysSet.add(d);
  }

  const recentLogs = logs.filter(
    (l) => String(l.review_date || '').slice(0, 10) >= weekAgo
  );
  const accuracy7d = recentLogs.length
    ? Math.round(
        (recentLogs.filter((l) => l.is_correct).length / recentLogs.length) * 100
      )
    : null;

  // Determine today's drill & output activity using local WIB/client date
  let drillDoneToday = false;
  let outputDoneToday = false;
  for (const att of attempts) {
    const localDay = isoToLocalDate(String(att.created_at || ''), tzOffset);
    if (localDay !== today) continue;
    const sec = String(att.section || '');
    if (DRILL_SECTIONS.has(sec)) drillDoneToday = true;
    if (OUTPUT_SECTIONS.has(sec)) outputDoneToday = true;
  }

  const completedModuleIds = new Set<string>();
  for (const m of modules) {
    if (m.completed) completedModuleIds.add(String(m.module_id));
    const localModDay = isoToLocalDate(String(m.updated_at || ''), tzOffset);
    if (localModDay === today) drillDoneToday = true;
  }

  const activeCurriculum = getEnglishModulesForTrack(profile.learning_track);
  const nextModuleRaw =
    activeCurriculum.find((m) => !completedModuleIds.has(m.id)) ||
    activeCurriculum[0];
  const completedInTrack = activeCurriculum.filter((m) =>
    completedModuleIds.has(m.id)
  ).length;

  // Sync 3-slot mission + Earned Rest Day state
  const mission = await syncTodayMission({
    supabase,
    userId: user.id,
    targetLang: profile.target_lang,
    today,
    reviewsToday,
    dueToday,
    drillDoneToday,
    outputDoneToday,
    currentRestTokens: Number(profile.rest_tokens ?? 1),
    currentPerfectStreak: Number(profile.perfect_days_streak ?? 0),
  });

  // Deterministic Readiness Index (0 AI calls)
  const recentAttemptPercents = attempts
    .slice(0, 10)
    .map((a) => (a.score_percent != null ? Number(a.score_percent) : null))
    .filter((v): v is number => v !== null);

  const readiness = calculateReadiness({
    totalWords,
    matureWords: mature,
    learningWords: learning,
    totalLapses,
    completedModules: completedInTrack,
    totalModules: activeCurriculum.length,
    accuracy7d,
    recentAttemptPercents,
    activeDaysLast7: activeDaysSet.size,
    todaySeconds,
    dailyGoalMinutes: profile.daily_goal_minutes,
    targetDate: profile.target_date ?? null,
    today,
  });

  const starterDecks = STARTER_DECKS.map((d) => ({
    id: d.id,
    title: d.title,
    badge: d.badge,
    recommendedFor: d.recommendedFor,
    description: d.description,
    count: d.items.length,
    installed: existingUnits.has(d.unit),
  }));

  return NextResponse.json({
    today,
    profile,
    summary: {
      totalWords,
      dueToday,
      overdueCount,
      mature,
      reviewsToday,
      accuracy7d,
      streak,
      todaySeconds,
      dailyGoalMinutes: profile.daily_goal_minutes,
    },
    mission,
    readiness,
    errorPatterns,
    nextModule: {
      id: nextModuleRaw.id,
      num: nextModuleRaw.num,
      category: nextModuleRaw.category,
      title: nextModuleRaw.title,
      completedCount: completedInTrack,
      totalModules: activeCurriculum.length,
    },
    needsOnboarding: !profile.learning_track || totalWords === 0,
    starterDecks,
  });
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const action = String(body.action || '');
  const today = resolveClientDate(body.date);

  // ACTION 1: Activate Earned Rest Day for today (preserves streak cleanly)
  if (action === 'use-rest-day') {
    const currentTokens = Math.max(0, Number(profile.rest_tokens ?? 1));
    if (currentTokens <= 0) {
      return NextResponse.json(
        { error: 'Token Rest Day kamu sedang habis. Selesaikan 3/3 misi harian selama 3 hari untuk dapat token baru!' },
        { status: 400 }
      );
    }

    const [existingRes, todayLogsRes] = await Promise.all([
      supabase
        .from('daily_missions')
        .select('review_done, drill_done, output_done, rest_day_used')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .eq('mission_date', today)
        .maybeSingle(),
      supabase
        .from('review_logs')
        .select('id')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .eq('review_date', today)
        .limit(1),
    ]);

    const existing = existingRes.data;
    const hasReviewsToday = (todayLogsRes.data || []).length > 0;

    if (existing?.rest_day_used) {
      return NextResponse.json({ ok: true, alreadyUsed: true, restTokens: currentTokens });
    }
    if (
      hasReviewsToday ||
      existing?.review_done ||
      existing?.drill_done ||
      existing?.output_done
    ) {
      return NextResponse.json(
        { error: 'Streak hari ini sudah aman karena kamu sudah belajar hari ini!' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const { error: seedErr } = await supabase.from('daily_missions').upsert(
      {
        user_id: user.id,
        target_lang: profile.target_lang,
        mission_date: today,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,target_lang,mission_date', ignoreDuplicates: true }
    );

    if (seedErr) {
      return NextResponse.json({ error: seedErr.message }, { status: 500 });
    }

    // Atomically claim rest_day_used only if still unused and no slot has completed
    const { data: claimedRows, error: missionErr } = await supabase
      .from('daily_missions')
      .update({
        rest_day_used: true,
        updated_at: nowIso,
      })
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .eq('mission_date', today)
      .eq('rest_day_used', false)
      .eq('review_done', false)
      .eq('drill_done', false)
      .eq('output_done', false)
      .select('id');

    if (missionErr) {
      return NextResponse.json({ error: missionErr.message }, { status: 500 });
    }

    if (!claimedRows || claimedRows.length === 0) {
      return NextResponse.json({ ok: true, alreadyUsed: true, restTokens: currentTokens });
    }

    const nextTokens = Math.max(0, currentTokens - 1);
    await supabase
      .from('profiles')
      .update({ rest_tokens: nextTokens, updated_at: nowIso })
      .eq('id', user.id)
      .eq('rest_tokens', currentTokens);

    return NextResponse.json({ ok: true, restTokens: nextTokens });
  }

  // ACTION 2: Seed 1 or more Starter Decks into vocab_cards (0 AI calls, anti-overwrite!)
  if (action === 'seed-starter-deck' || action === 'complete-onboarding') {
    let updatedProfile = profile;

    if (action === 'complete-onboarding') {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (
        typeof body.learning_track === 'string' &&
        (LEARNING_TRACKS as string[]).includes(body.learning_track)
      ) {
        updates.learning_track = body.learning_track as LearningTrack;
      } else {
        updates.learning_track = 'both';
      }
      if (
        typeof body.toefl_track === 'string' &&
        (TOEFL_TRACKS as string[]).includes(body.toefl_track)
      ) {
        updates.toefl_track = body.toefl_track as ToeflTrack;
      }
      if (
        typeof body.cefr_level === 'string' &&
        (CEFR_LEVELS as string[]).includes(body.cefr_level)
      ) {
        updates.cefr_level = body.cefr_level as CefrLevel;
      }
      if (body.target_score != null && body.target_score !== '') {
        const s = Math.round(Number(body.target_score));
        if (Number.isFinite(s) && s >= 10 && s <= 677) {
          updates.target_score = s;
        }
      }
      if (
        typeof body.target_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.target_date.trim())
      ) {
        updates.target_date = body.target_date.trim();
      }
      if (typeof body.daily_goal_minutes === 'number') {
        updates.daily_goal_minutes = Math.min(
          240,
          Math.max(5, Math.round(body.daily_goal_minutes))
        );
      }

      const { data: profData, error: profErr } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select('*')
        .single();

      if (profErr) {
        return NextResponse.json({ error: profErr.message }, { status: 500 });
      }
      updatedProfile = {
        ...profData,
        target_lang: resolveActiveTargetLang(profData.target_lang),
        email: user.email,
      };
    }

    const rawDeckIds = Array.isArray(body.deckIds)
      ? body.deckIds.map((x) => String(x))
      : typeof body.deckId === 'string'
        ? [body.deckId]
        : [];

    let seededCount = 0;
    const seededDecks: string[] = [];

    if (rawDeckIds.length > 0) {
      const { data: existingRows } = await supabase
        .from('vocab_cards')
        .select('word')
        .eq('user_id', user.id)
        .eq('target_lang', 'English');

      const existingSet = new Set(
        (existingRows || []).map((r) => String(r.word).toLowerCase())
      );

      const rowsToInsert: Array<Record<string, unknown>> = [];
      for (const did of rawDeckIds) {
        const deck = getStarterDeckById(did);
        if (!deck) continue;
        seededDecks.push(deck.title);
        for (const item of deck.items) {
          const k = item.word.toLowerCase();
          if (existingSet.has(k)) continue;
          existingSet.add(k);
          rowsToInsert.push({
            user_id: user.id,
            target_lang: 'English',
            word: item.word,
            meaning: item.meaning,
            ipa_phonetics: item.ipa_phonetics,
            example: item.example,
            example_translation: item.example_translation,
            unit: deck.unit,
            notes: item.notes,
            source_module: 'starter_deck',
            grammar_tag: item.grammar_tag,
            reps: 0,
            ef: 2.5,
            interval_days: 0,
            due_date: today,
            last_review: null,
            lapses: 0,
            total_reviews: 0,
            correct_count: 0,
          });
        }
      }

      if (rowsToInsert.length > 0) {
        const { error: insertErr } = await supabase
          .from('vocab_cards')
          .upsert(rowsToInsert, {
            onConflict: 'user_id,target_lang,word',
            ignoreDuplicates: true,
          });
        if (insertErr) {
          return NextResponse.json({ error: insertErr.message }, { status: 500 });
        }
        seededCount = rowsToInsert.length;
      }
    }

    return NextResponse.json({
      ok: true,
      profile: updatedProfile,
      seededCount,
      seededDecks,
    });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
