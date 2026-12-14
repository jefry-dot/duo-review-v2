import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson } from '@/lib/ai/router';
import { buildToeflDrillPrompt } from '@/lib/ai/prompts';
import { markDailyMissionSlot } from '@/lib/missions';

type DrillSection = 'structure' | 'error' | 'vocab' | 'reading' | 'listening';

const ALLOWED_SECTIONS: DrillSection[] = [
  'structure',
  'error',
  'vocab',
  'reading',
  'listening',
];

function estimateToeflScore(pct: number, track: string): number {
  const clamped = Math.max(0, Math.min(100, pct));
  if (track === 'IBT') {
    // 0-30 single section scaled score (displayed clearly)
    return Math.round((clamped / 100) * 30);
  }
  // 310-677 ITP estimated band
  return Math.round(310 + (clamped / 100) * 367);
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // Save completed drill attempt to toefl_attempts
  if (body.action === 'save-attempt') {
    const rawSec = String(body.section || 'structure') as DrillSection;
    if (!ALLOWED_SECTIONS.includes(rawSec)) {
      return NextResponse.json({ error: 'Section tidak valid.' }, { status: 400 });
    }
    const section: DrillSection = rawSec;
    const topicTag = String(body.topicTag || '').slice(0, 100);
    const totalQuestions = Math.max(1, Number(body.totalQuestions) || 1);
    const correctCount = Math.max(
      0,
      Math.min(totalQuestions, Number(body.correctCount) || 0)
    );
    const scorePercent = Math.round((correctCount / totalQuestions) * 100);
    const estimatedScore = estimateToeflScore(scorePercent, profile.toefl_track);
    const timeSpentSeconds = Math.max(0, Math.round(Number(body.timeSpentSeconds) || 0));

    const { data, error } = await supabase
      .from('toefl_attempts')
      .insert({
        user_id: user.id,
        target_lang: 'English',
        section,
        topic_tag: topicTag,
        total_questions: totalQuestions,
        correct_count: correctCount,
        score_percent: scorePercent,
        estimated_score: estimatedScore,
        time_spent_seconds: timeSpentSeconds,
        ai_feedback_json: {
          ...(typeof body.feedback === 'object' && body.feedback !== null
            ? (body.feedback as Record<string, unknown>)
            : {}),
          track: profile.toefl_track,
        },
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await markDailyMissionSlot(
      supabase,
      user.id,
      'English',
      'drill_done',
      typeof body.date === 'string' ? body.date : undefined
    );

    return NextResponse.json({
      attempt: data,
      scorePercent,
      estimatedScore,
      track: profile.toefl_track,
    });
  }

  const rawSection = String(body.section || 'structure') as DrillSection;
  const section: DrillSection = ALLOWED_SECTIONS.includes(rawSection)
    ? rawSection
    : 'structure';

  const { data: weakCards } = await supabase
    .from('vocab_cards')
    .select('word, lapses')
    .eq('user_id', user.id)
    .eq('target_lang', 'English')
    .order('lapses', { ascending: false })
    .limit(10);

  const weakWords = (weakCards || []).map((c) => String(c.word));

  try {
    const prompt = buildToeflDrillPrompt({
      section,
      toeflTrack: profile.toefl_track,
      cefrLevel: profile.cefr_level,
      weakWords,
    });

    const generated = await generateAiJson<Record<string, unknown>>(prompt, {
      tier: 'standard',
    });

    return NextResponse.json({
      section,
      track: profile.toefl_track,
      ...generated,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menyusun soal TOEFL. Coba beberapa saat lagi.',
      },
      { status: 503 }
    );
  }
}
