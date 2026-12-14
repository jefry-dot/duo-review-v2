import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildAdvisorPrompt, buildPlacementTestPrompt } from '@/lib/ai/prompts';
import { resolveClientDate, type CefrLevel } from '@/types/database';

interface PlacementQuestion {
  id: number;
  level: CefrLevel;
  category: string;
  question: string;
  options: string[];
  answer: string;
  trick: string;
}

const FALLBACK_PLACEMENT_QUESTIONS: PlacementQuestion[] = [
  {
    id: 1,
    level: 'A1',
    category: 'Structure',
    question: 'She _____ to the university library every morning before class.',
    options: ['go', 'goes', 'going', 'gone'],
    answer: 'goes',
    trick: 'Subjek tunggal "She" pada Present Simple membutuhkan akhiran -s/-es ("goes").',
  },
  {
    id: 2,
    level: 'A2',
    category: 'Academic Vocab',
    question: 'The word **brief** in "The professor gave a brief summary" is closest in meaning to:',
    options: ['short', 'loud', 'difficult', 'ancient'],
    answer: 'short',
    trick: 'Brief = singkat / pendek (short, concise).',
  },
  {
    id: 3,
    level: 'B1',
    category: 'Structure',
    question: '_____ the heavy rain, the outdoor science exhibition attracted hundreds of visitors.',
    options: ['Although', 'Because', 'Despite', 'Whereas'],
    answer: 'Despite',
    trick: '"the heavy rain" adalah Noun Phrase (tanpa verb), jadi wajib pakai preposisi "Despite" (bukan Although + S + V).',
  },
  {
    id: 4,
    level: 'B1',
    category: 'Error Recognition',
    question: 'The number [A] of students enrolled [B] in biology courses [C] have [D] doubled this year.',
    options: ['[A] The number', '[B] enrolled', '[C] biology courses', '[D] have'],
    answer: '[D] have',
    trick: '"The number of + Plural Noun" selalu menggunakan Verb tunggal -> seharusnya "has"!',
  },
  {
    id: 5,
    level: 'B1',
    category: 'Academic Vocab',
    question: 'The word **abundant** in "Abundant rainfall supports dense forests" is closest in meaning to:',
    options: ['scarce', 'plentiful', 'toxic', 'temporary'],
    answer: 'plentiful',
    trick: 'Abundant = melimpah (sinonim TOEFL: plentiful, ample).',
  },
  {
    id: 6,
    level: 'B2',
    category: 'Structure',
    question: 'The ancient observatory _____ on a high plateau offers clear views of the night sky.',
    options: ['is locating', 'located', 'which locating', 'was located'],
    answer: 'located',
    trick: 'Sudah ada Verb utama "offers". Jadi bagian rumpang adalah Reduced Passive Relative Clause ("located").',
  },
  {
    id: 7,
    level: 'B2',
    category: 'Error Recognition',
    question: 'Modern laboratory [A] equipments [B] must be calibrated [C] before each experiment [D].',
    options: ['[A] Modern laboratory', '[B] equipments', '[C] be calibrated', '[D] each experiment'],
    answer: '[B] equipments',
    trick: '"Equipment" adalah Uncountable Noun di TOEFL — tidak boleh ditambah akhiran -s!',
  },
  {
    id: 8,
    level: 'B2',
    category: 'Academic Vocab',
    question: 'The word **plausible** in "She proposed a plausible hypothesis" is closest in meaning to:',
    options: ['credible', 'impossible', 'irrelevant', 'hostile'],
    answer: 'credible',
    trick: 'Plausible = masuk akal / dapat dipercaya (credible, reasonable).',
  },
  {
    id: 9,
    level: 'C1',
    category: 'Structure',
    question: 'Seldom _____ such rapid ecological recovery after a volcanic eruption.',
    options: ['biologists have observed', 'have biologists observed', 'observed biologists', 'biologists observed'],
    answer: 'have biologists observed',
    trick: 'Kata negatif "Seldom" di awal kalimat memicu Negative Inversion: Auxiliary + Subject + Verb ("have biologists observed").',
  },
  {
    id: 10,
    level: 'C1',
    category: 'Structure',
    question: '_____ the bridge been reinforced earlier, it would have withstood the earthquake.',
    options: ['If', 'Were', 'Had', 'Should'],
    answer: 'Had',
    trick: 'Conditional Type 3 tanpa "If" (Inverted): Had + S + V3 ..., S + would have + V3.',
  },
];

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

  const action = String(body.action || 'advisor');

  // ACTION A: Generate 10-question Adaptive Placement Test
  if (action === 'placement') {
    if (hasAnyAiConfigured()) {
      try {
        const prompt = buildPlacementTestPrompt(profile.toefl_track);
        const res = await generateAiJson<{ questions?: PlacementQuestion[] }>(
          prompt,
          { tier: 'standard' }
        );
        if (Array.isArray(res.questions) && res.questions.length >= 6) {
          return NextResponse.json({ questions: res.questions, ai: true });
        }
      } catch {
        // Fallback to curated 10-question placement test
      }
    }
    return NextResponse.json({
      questions: FALLBACK_PLACEMENT_QUESTIONS,
      ai: false,
    });
  }

  // ACTION B: Save Placement Test result & update user's CEFR level
  if (action === 'placement-save') {
    const total = Math.max(1, Math.min(50, Math.round(Number(body.totalQuestions) || 10)));
    const correct = Math.max(0, Math.min(total, Math.round(Number(body.correctCount) || 0)));
    const pct = Math.round((correct / total) * 100);

    let cefr: CefrLevel = 'A1';
    if (pct >= 90) cefr = 'C1';
    else if (pct >= 70) cefr = 'B2';
    else if (pct >= 50) cefr = 'B1';
    else if (pct >= 30) cefr = 'A2';

    const estimatedItp = Math.round(350 + (pct / 100) * 280);
    const estimatedIbt = Math.round(28 + (pct / 100) * 86);
    const estimatedScore =
      profile.toefl_track === 'IBT' ? estimatedIbt : estimatedItp;

    const { data: existingProg } = await supabase
      .from('module_progress')
      .select('best_score')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .eq('module_id', 'placement_test')
      .maybeSingle();

    const bestScore = Math.max(Number(existingProg?.best_score) || 0, pct);

    const [profileRes] = await Promise.all([
      supabase
        .from('profiles')
        .update({ cefr_level: cefr, updated_at: new Date().toISOString() })
        .eq('id', user.id),
      supabase.from('module_progress').upsert(
        {
          user_id: user.id,
          target_lang: profile.target_lang,
          module_id: 'placement_test',
          completed: true,
          quiz_passed: true,
          best_score: bestScore,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,target_lang,module_id' }
      ),
      supabase.from('toefl_attempts').insert({
        user_id: user.id,
        target_lang: profile.target_lang,
        section: 'placement',
        topic_tag: `CEFR ${cefr}`,
        total_questions: total,
        correct_count: correct,
        score_percent: pct,
        estimated_score: estimatedScore,
        time_spent_seconds: Math.max(0, Math.round(Number(body.timeSpentSeconds) || 0)),
        ai_feedback_json: {
          cefr,
          track: profile.toefl_track,
          estimatedItp,
          estimatedIbt,
        },
      }),
    ]);

    if (profileRes.error) {
      return NextResponse.json({ error: profileRes.error.message }, { status: 500 });
    }

    return NextResponse.json({
      cefr,
      scorePercent: pct,
      estimatedItp,
      estimatedIbt,
      estimatedScore,
    });
  }

  // ACTION C: Personal AI Study Advisor
  const customGoal = String(
    body.customGoal ||
      (profile.target_lang === 'English'
        ? `Persiapan TOEFL ${profile.toefl_track} & Speaking Fluency`
        : `Penguasaan ${profile.target_lang} Bertahap`)
  ).trim();

  const [cardsRes, attemptsRes] = await Promise.all([
    supabase
      .from('vocab_cards')
      .select('word, meaning, unit, reps, interval_days, lapses, due_date, total_reviews, correct_count')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang),
    supabase
      .from('toefl_attempts')
      .select('section, score_percent')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const cards = cardsRes.data || [];
  const today = resolveClientDate(body.date);
  const totalWords = cards.length;
  const dueCount = cards.filter(
    (c) => String(c.due_date).slice(0, 10) <= today
  ).length;
  const matureCount = cards.filter((c) => (Number(c.interval_days) || 0) >= 21).length;

  const hardest = cards
    .filter(
      (c) =>
        (Number(c.lapses) || 0) > 0 ||
        ((Number(c.total_reviews) || 0) > 0 &&
          Number(c.correct_count) < Number(c.total_reviews))
    )
    .sort((a, b) => (Number(b.lapses) || 0) - (Number(a.lapses) || 0))
    .slice(0, 8)
    .map((c) => `${c.word} (${c.meaning}, salah ${c.lapses}x)`);

  const recentWords = cards.slice(-15).map((c) => String(c.word));
  const studiedUnits = Array.from(
    new Set(cards.map((c) => String(c.unit || '')).filter(Boolean))
  ).slice(-10);

  const weakToeflSections = (attemptsRes.data || [])
    .filter((a) => a.score_percent !== null && Number(a.score_percent) < 75)
    .slice(0, 5)
    .map((a) => `${a.section} (${a.score_percent}%)`);

  try {
    const prompt = buildAdvisorPrompt({
      targetLang: profile.target_lang,
      cefrLevel: profile.cefr_level,
      toeflTrack: profile.toefl_track,
      customGoal,
      totalWords,
      dueCount,
      matureCount,
      hardest,
      recentWords,
      studiedUnits,
      weakToeflSections,
    });

    const data = await generateAiJson(prompt, { tier: 'standard' });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memuat rekomendasi Personal AI.',
      },
      { status: 503 }
    );
  }
}
