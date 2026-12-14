import { after, NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import {
  buildSoftReschedulePlan,
  computeCardPriorityScore,
  computeMemoryRadar,
  getIntervalPreview,
  getStageType,
  MC_TYPES,
  shuffleArray,
  uniqueArray,
} from '@/lib/sm2';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildReviewQuestionsPrompt } from '@/lib/ai/prompts';
import { fetchReviewLogsForStats } from '@/lib/review-stats';
import {
  resolveClientDate,
  type QuestionType,
  type ReviewQuestion,
  type VocabCard,
} from '@/types/database';

interface RawAiQuestion {
  id?: string;
  type?: QuestionType;
  prompt?: string;
  audio?: string;
  sentence?: string;
  hint?: string;
  options?: string[];
  tokens?: string[];
  answer?: string;
  explanation?: string;
  cached?: boolean;
}

function localFallbackQuestion(card: VocabCard, all: VocabCard[]): RawAiQuestion {
  const type = getStageType(card.reps);
  const others = shuffleArray(all.filter((o) => o.id !== card.id));

  if ((type === 'assemble' || type === 'translate') && card.example) {
    const rawTokens = card.example.trim().split(/\s+/).filter(Boolean);
    if (rawTokens.length >= 2) {
      const distractors = others
        .slice(0, 3)
        .map((o) => o.word)
        .filter(Boolean);
      return {
        type: 'assemble',
        prompt: card.example_translation || `Susun kalimat: ${card.meaning}`,
        sentence: card.example,
        tokens: shuffleArray(rawTokens.concat(distractors)),
        answer: card.example,
        options: [],
      };
    }
  }

  if (type === 'listen') {
    const targetSpeech = card.example || card.word;
    const rawTokens = targetSpeech.trim().split(/\s+/).filter(Boolean);
    if (rawTokens.length >= 2) {
      const distractors = others
        .slice(0, 3)
        .map((o) => o.word)
        .filter(Boolean);
      return {
        type: 'listen',
        prompt: 'Dengarkan audio dan susun kalimatnya',
        audio: targetSpeech,
        tokens: shuffleArray(rawTokens.concat(distractors)),
        answer: targetSpeech,
        options: [],
      };
    }
    return {
      type: 'listen',
      prompt: 'Dengarkan audio, pilih artinya',
      audio: card.word,
      options: shuffleArray(
        uniqueArray([card.meaning, ...others.slice(0, 3).map((o) => o.meaning)])
      ),
      answer: card.meaning,
    };
  }

  if (type === 'cloze' && card.example) {
    const escaped = card.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'i');
    if (re.test(card.example)) {
      return {
        type: 'cloze',
        sentence: card.example.replace(re, '___'),
        hint: card.example_translation || `Artinya: ${card.meaning}`,
        answer: card.word,
        options: [],
      };
    }
  }

  if (type === 'translate' || others.length < 3) {
    return {
      type: 'type_word',
      prompt: `Tulis dalam bahasa target: ${card.meaning}`,
      hint: card.example_translation ? `Konteks: ${card.example_translation}` : '',
      answer: card.word,
      options: [],
    };
  }

  return {
    type: 'mc_meaning',
    prompt: card.word,
    audio: card.word,
    options: shuffleArray(
      uniqueArray([card.meaning, ...others.slice(0, 3).map((o) => o.meaning)])
    ),
    answer: card.meaning,
  };
}

function decorateQuestion(
  card: VocabCard,
  q: RawAiQuestion,
  meta: { ai: boolean; cached?: boolean; practice?: boolean }
): ReviewQuestion {
  const stageType = q.type || getStageType(card.reps);
  let options: string[] = [];
  if (MC_TYPES.includes(stageType) && Array.isArray(q.options) && q.options.length) {
    const ans = String(q.answer || card.meaning);
    options = shuffleArray(
      uniqueArray([ans, ...q.options.filter((o) => o !== ans)]).slice(0, 4)
    );
  } else if (Array.isArray(q.options)) {
    options = q.options;
  }

  return {
    id: card.id,
    word: card.word,
    meaning: card.meaning,
    ipa_phonetics: card.ipa_phonetics,
    example: card.example,
    exampleTr: card.example_translation,
    notes: card.notes,
    reps: card.reps,
    interval: card.interval_days,
    preview: getIntervalPreview(card),
    type: stageType,
    prompt: q.prompt || '',
    audio: q.audio || card.word,
    sentence: q.sentence || '',
    hint: q.hint || '',
    options,
    tokens: Array.isArray(q.tokens) ? shuffleArray(q.tokens) : [],
    answer: String(q.answer || card.meaning),
    explanation: q.explanation || '',
    ai: meta.ai,
    cached: meta.cached,
    practice: meta.practice,
  };
}

export async function GET(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const summaryOnly = searchParams.get('summary') === '1';
  const rawMode = searchParams.get('mode');
  const mode: 'due' | 'practice' | 'rescue' =
    rawMode === 'practice'
      ? 'practice'
      : rawMode === 'rescue'
        ? 'rescue'
        : 'due';
  const limit = Math.min(25, Math.max(1, Number(searchParams.get('limit')) || 15));
  const today = resolveClientDate(searchParams.get('date'));

  const [cardsRes, logStats] = await Promise.all([
    supabase
      .from('vocab_cards')
      .select('*')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang),
    fetchReviewLogsForStats(supabase, user.id, profile.target_lang, today, false),
  ]);

  if (cardsRes.error) {
    return NextResponse.json({ error: cardsRes.error.message }, { status: 500 });
  }

  const allCards = (cardsRes.data || []) as VocabCard[];
  const dueCards = allCards
    .filter((c) => String(c.due_date).slice(0, 10) <= today)
    .sort(
      (a, b) =>
        String(a.due_date).localeCompare(String(b.due_date)) ||
        b.lapses - a.lapses
    );

  const matureCount = allCards.filter((c) => c.interval_days >= 21).length;
  const { reviewsToday, streak } = logStats;

  const memoryRadar = computeMemoryRadar(allCards, today);

  if (summaryOnly) {
    return NextResponse.json({
      targetLang: profile.target_lang,
      totalWords: allCards.length,
      dueToday: dueCards.length,
      overdueCount: memoryRadar.overdueCount,
      mature: matureCount,
      reviewsToday,
      streak,
      memoryRadar,
    });
  }

  const sessionCards =
    mode === 'practice'
      ? dueCards
          .concat(shuffleArray(allCards.filter((c) => String(c.due_date).slice(0, 10) > today)))
          .slice(0, limit)
      : mode === 'rescue'
        ? dueCards
            .slice()
            .sort(
              (a, b) =>
                computeCardPriorityScore(b, today) -
                computeCardPriorityScore(a, today)
            )
            .slice(0, Math.min(limit, 12))
        : dueCards.slice(0, limit);

  if (!sessionCards.length) {
    return NextResponse.json({
      questions: [],
      totalDue: dueCards.length,
      totalWords: allCards.length,
      mode,
      aiUsed: false,
      aiError: null,
    });
  }

  // 1. Check Question Bank Cache first (match BOTH card_id AND current SM-2 stage q_type!)
  const cardIds = sessionCards.map((c) => c.id);
  const expectedTypeByCardId = new Map<string, QuestionType>(
    sessionCards.map((c) => [c.id, getStageType(c.reps)])
  );

  const { data: cachedRows } = await supabase
    .from('question_bank')
    .select('*')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang)
    .in('card_id', cardIds);

  const cachedByCardId = new Map<string, RawAiQuestion>();
  const usedBankRows: Array<{ id: string; times_used: number }> = [];

  for (const row of cachedRows || []) {
    const cid = String(row.card_id || '');
    const rowType = (row.q_type as QuestionType) || 'mc_meaning';
    const expectedType = expectedTypeByCardId.get(cid);
    if (cid && expectedType && rowType === expectedType && !cachedByCardId.has(cid)) {
      cachedByCardId.set(cid, {
        id: cid,
        type: rowType,
        prompt: String(row.prompt || ''),
        audio: String(row.audio_text || ''),
        sentence: String(row.sentence || ''),
        hint: String(row.hint || ''),
        options: Array.isArray(row.options_json) ? (row.options_json as string[]) : [],
        tokens: Array.isArray(row.tokens_json) ? (row.tokens_json as string[]) : [],
        answer: String(row.answer || ''),
        explanation: String(row.explanation || ''),
        cached: true,
      });
      usedBankRows.push({
        id: String(row.id),
        times_used: Number(row.times_used) || 1,
      });
    }
  }

  // 2. Call AI only for cards missing a cached question for their current SM-2 stage
  const missingCards = sessionCards.filter((c) => !cachedByCardId.has(c.id));
  const newAiByCardId = new Map<string, RawAiQuestion>();
  let aiError: string | null = null;

  if (missingCards.length > 0 && hasAnyAiConfigured()) {
    try {
      for (let i = 0; i < missingCards.length; i += 8) {
        const chunk = missingCards.slice(i, i + 8);
        const chunkIds = new Set(chunk.map((c) => c.id));
        const prompt = buildReviewQuestionsPrompt(
          chunk.map((c) => ({
            id: c.id,
            word: c.word,
            meaning: c.meaning,
            example: c.example,
            type: getStageType(c.reps),
          })),
          profile.target_lang,
          profile.native_lang
        );

        const parsed = await generateAiJson<{ questions?: RawAiQuestion[] }>(
          prompt,
          { tier: 'fast' }
        );

        const toCache = [];
        for (const q of parsed.questions || []) {
          const qid = String(q?.id || '');
          // Validate card_id belongs to chunk before caching so bad AI IDs never fail batch insert
          if (q && qid && chunkIds.has(qid) && q.answer) {
            const resolvedType = expectedTypeByCardId.get(qid) || q.type || 'mc_meaning';
            const normalizedQ: RawAiQuestion = { ...q, id: qid, type: resolvedType };
            newAiByCardId.set(qid, normalizedQ);
            toCache.push({
              user_id: user.id,
              card_id: qid,
              target_lang: profile.target_lang,
              q_type: resolvedType,
              prompt: String(q.prompt || ''),
              audio_text: String(q.audio || ''),
              sentence: String(q.sentence || ''),
              hint: String(q.hint || ''),
              options_json: Array.isArray(q.options) ? q.options : [],
              tokens_json: Array.isArray(q.tokens) ? q.tokens : [],
              answer: String(q.answer || ''),
              explanation: String(q.explanation || ''),
              times_used: 1,
            });
          }
        }

        if (toCache.length) {
          await supabase.from('question_bank').insert(toCache);
        }
      }
    } catch {
      aiError = 'Layanan AI sedang sibuk. Soal disiapkan dalam mode lokal.';
    }
  }

  // Increment times_used for cached questions via Next.js after() so serverless doesn't drop it
  if (usedBankRows.length) {
    after(async () => {
      await Promise.all(
        usedBankRows.map((r) =>
          supabase
            .from('question_bank')
            .update({ times_used: r.times_used + 1 })
            .eq('id', r.id)
            .eq('user_id', user.id)
        )
      );
    });
  }

  const questions: ReviewQuestion[] = sessionCards.map((card) => {
    const q = cachedByCardId.get(card.id) || newAiByCardId.get(card.id);
    if (q && q.answer) {
      return decorateQuestion(card, q, {
        ai: true,
        cached: Boolean(q.cached),
        practice: mode === 'practice',
      });
    }
    return decorateQuestion(card, localFallbackQuestion(card, allCards), {
      ai: false,
      cached: false,
      practice: mode === 'practice',
    });
  });

  return NextResponse.json({
    questions: shuffleArray(questions),
    totalDue: dueCards.length,
    totalWords: allCards.length,
    mode,
    aiUsed: cachedByCardId.size > 0 || newAiByCardId.size > 0,
    aiError,
  });
}

/**
 * POST /api/review/session
 * action: 'soft-reschedule' -> Keeps top 12 highest-priority due cards for today
 * and gently spreads the remaining backlog across the next 1..4 days without changing SM-2 reps/ef.
 */
export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { action?: string; date?: string; keepCount?: number } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (body.action !== 'soft-reschedule') {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }

  const today = resolveClientDate(body.date);
  const keepCount = Math.min(20, Math.max(8, Number(body.keepCount) || 12));

  const { data: cards, error } = await supabase
    .from('vocab_cards')
    .select('id, due_date, interval_days, ef, lapses, reps, total_reviews')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang)
    .lte('due_date', today);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const dueCards = (cards || []) as Array<{
    id: string;
    due_date: string;
    interval_days: number;
    ef: number;
    lapses: number;
    reps: number;
    total_reviews: number;
  }>;

  const plan = buildSoftReschedulePlan(dueCards, today, keepCount);
  if (plan.length === 0) {
    return NextResponse.json({
      ok: true,
      rescheduledCount: 0,
      keptToday: dueCards.length,
    });
  }

  // Group updates by target date so we only run 2–4 batch UPDATE queries!
  const idsByDate = new Map<string, string[]>();
  for (const item of plan) {
    const arr = idsByDate.get(item.nextDueDate) || [];
    arr.push(item.id);
    idsByDate.set(item.nextDueDate, arr);
  }

  const batchResults = await Promise.all(
    Array.from(idsByDate.entries()).map(([nextDate, ids]) =>
      supabase
        .from('vocab_cards')
        .update({ due_date: nextDate })
        .eq('user_id', user.id)
        .in('id', ids)
    )
  );
  const failedBatch = batchResults.find((r) => r.error);
  if (failedBatch?.error) {
    return NextResponse.json(
      { error: failedBatch.error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    rescheduledCount: plan.length,
    keptToday: Math.min(keepCount, dueCards.length),
    spreadDays: idsByDate.size,
  });
}
