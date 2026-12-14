import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson } from '@/lib/ai/router';
import { buildToeflWritingEvalPrompt } from '@/lib/ai/prompts';
import { markDailyMissionSlot, recordErrorPatterns } from '@/lib/missions';

const WRITING_PROMPTS = [
  {
    id: 'w_remote_study',
    category: 'Academic Discussion',
    title: 'Online vs. In-Person University Classes',
    prompt:
      'Many universities now offer hybrid or fully online degree programs. Do you think online courses are as effective as traditional in-person lectures for developing critical thinking skills? Support your opinion with specific reasons and examples (150–250 words).',
    suggestedMinutes: 15,
  },
  {
    id: 'w_ai_education',
    category: 'Academic Discussion',
    title: 'AI Assistants in Academic Research',
    prompt:
      'Some educators argue that AI writing tools weaken students’ independent analytical skills, while others believe AI helps learners focus on higher-level ideas. Which view do you agree with, and why? Write 150–250 words.',
    suggestedMinutes: 15,
  },
  {
    id: 'w_public_transport',
    category: 'Independent Essay',
    title: 'Subsidizing Public Transit vs. Building Roads',
    prompt:
      'To reduce traffic congestion in rapidly growing cities, should governments invest more funding in free public transportation or in expanding highway infrastructure? Explain your position clearly with concrete examples (150–250 words).',
    suggestedMinutes: 15,
  },
  {
    id: 'w_gap_year',
    category: 'Independent Essay',
    title: 'Taking a Gap Year Before University',
    prompt:
      'Some students choose to work or travel for one year after high school before entering university, while others prefer to begin higher education immediately. Which approach offers greater long-term benefits? Support your view in 150–250 words.',
    suggestedMinutes: 15,
  },
  {
    id: 'w_env_growth',
    category: 'Academic Discussion',
    title: 'Environmental Protection vs. Economic Growth',
    prompt:
      'In developing economies, policymakers often debate whether strict environmental regulations slow down job creation. Can a country achieve rapid industrial growth without harming local ecosystems? Give specific reasons in 150–250 words.',
    suggestedMinutes: 15,
  },
];

export async function GET() {
  const { user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ prompts: WRITING_PROMPTS });
}

interface WritingEvalResult {
  bandScore: number;
  scaledScore: number;
  summary: string;
  rubric: {
    taskDevelopment: number;
    organization: number;
    grammarAccuracy: number;
    vocabularyRange: number;
  };
  strengths: string[];
  grammarFixes: Array<{
    original: string;
    corrected: string;
    reason: string;
    grammarTag?: string;
  }>;
  upgradedVocabulary: Array<{
    basic: string;
    academic: string;
    ipa?: string;
    meaning: string;
  }>;
  suggestedCards?: Array<{
    word: string;
    meaning: string;
    ipa?: string;
    example?: string;
    exampleTranslation?: string;
    notes?: string;
    grammarTag?: string;
  }>;
  nativeBand5Rewrite: string;
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    promptText?: string;
    topicTitle?: string;
    essay?: string;
    timeSpentSeconds?: number;
    date?: string;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const promptText = String(body.promptText || '').trim();
  const essay = String(body.essay || '').trim();
  const wordCount = essay.split(/\s+/).filter(Boolean).length;

  if (wordCount < 30) {
    return NextResponse.json(
      { error: 'Esai terlalu singkat (minimal 30 kata agar bisa dinilai rubrik TOEFL).' },
      { status: 400 }
    );
  }

  try {
    const prompt = buildToeflWritingEvalPrompt({
      promptText,
      essay,
      toeflTrack: profile.toefl_track,
      wordCount,
    });

    const evalResult = await generateAiJson<WritingEvalResult>(prompt, {
      tier: 'standard',
    });

    const band = Math.max(0, Math.min(5, Number(evalResult.bandScore) || 3));
    const scaled = Math.max(
      0,
      Math.min(30, Math.round(Number(evalResult.scaledScore) || band * 6))
    );
    const scorePercent = Math.round((band / 5) * 100);
    const rawRubric = (evalResult.rubric || {}) as Partial<WritingEvalResult['rubric']>;
    const safeRubric = {
      taskDevelopment: Math.max(1, Math.min(5, Math.round(Number(rawRubric.taskDevelopment) || Math.round(band)))),
      organization: Math.max(1, Math.min(5, Math.round(Number(rawRubric.organization) || Math.round(band)))),
      grammarAccuracy: Math.max(1, Math.min(5, Math.round(Number(rawRubric.grammarAccuracy) || Math.round(band)))),
      vocabularyRange: Math.max(1, Math.min(5, Math.round(Number(rawRubric.vocabularyRange) || Math.round(band)))),
    };

    await supabase.from('toefl_attempts').insert({
      user_id: user.id,
      target_lang: 'English',
      section: 'writing',
      topic_tag: String(body.topicTitle || 'TOEFL Writing').slice(0, 100),
      total_questions: 1,
      correct_count: band >= 3.5 ? 1 : 0,
      score_percent: scorePercent,
      estimated_score: scaled,
      time_spent_seconds: Math.max(0, Math.round(Number(body.timeSpentSeconds) || 0)),
      ai_feedback_json: {
        wordCount,
        bandScore: band,
        scaledScore: scaled,
        rubric: safeRubric,
      },
    });

    const grammarFixes = Array.isArray(evalResult.grammarFixes)
      ? evalResult.grammarFixes
      : [];
    const writingErrorEntries = grammarFixes
      .filter((g) => g && g.grammarTag)
      .map((g) => ({
        grammarTag: String(g.grammarTag),
        sourceModule: 'writing',
        example: `${g.original} -> ${g.corrected}`,
      }));
    await Promise.all([
      markDailyMissionSlot(
        supabase,
        user.id,
        'English',
        'output_done',
        typeof body.date === 'string' ? body.date : undefined
      ),
      writingErrorEntries.length > 0
        ? recordErrorPatterns(supabase, user.id, 'English', writingErrorEntries)
        : Promise.resolve(),
    ]);

    return NextResponse.json({
      wordCount,
      evaluation: {
        ...evalResult,
        bandScore: band,
        scaledScore: scaled,
        summary: String(evalResult.summary || ''),
        rubric: safeRubric,
        strengths: Array.isArray(evalResult.strengths) ? evalResult.strengths : [],
        grammarFixes: Array.isArray(evalResult.grammarFixes) ? evalResult.grammarFixes : [],
        upgradedVocabulary: Array.isArray(evalResult.upgradedVocabulary)
          ? evalResult.upgradedVocabulary
          : [],
        suggestedCards: Array.isArray(evalResult.suggestedCards)
          ? evalResult.suggestedCards
              .filter((c) => c && typeof c.word === 'string' && c.word.trim())
              .slice(0, 3)
          : [],
        nativeBand5Rewrite: String(evalResult.nativeBand5Rewrite || ''),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menilai esai TOEFL. Coba beberapa saat lagi.',
      },
      { status: 503 }
    );
  }
}
