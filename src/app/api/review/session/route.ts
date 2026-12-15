import { after, NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import {
  buildSoftReschedulePlan,
  computeCardPriorityScore,
  computeMemoryRadar,
  getDifficultyLevel,
  getIntervalPreview,
  getStageType,
  MC_TYPES,
  shuffleArray,
  uniqueArray,
} from '@/lib/sm2';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildReviewQuestionsPrompt } from '@/lib/ai/prompts';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import { fetchReviewLogsForStats } from '@/lib/review-stats';
import {
  resolveClientDate,
  type DuolingoSavedWordRef,
  type QuestionType,
  type ReviewQuestion,
  type VocabCard,
} from '@/types/database';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawAiQuestion {
  id?: string;
  type?: QuestionType;
  prompt?: string;
  contextSentence?: string;
  audio?: string;
  sentence?: string;
  hint?: string;
  options?: string[];
  tokens?: string[];
  answer?: string;
  explanation?: string;
  cached?: boolean;
}

function pickComboPartner(
  card: VocabCard,
  allCards: VocabCard[]
): VocabCard | null {
  const others = allCards.filter((o) => o.id !== card.id);
  if (!others.length) return null;
  const sameContext = others.filter(
    (o) =>
      (card.unit && o.unit && o.unit === card.unit) ||
      (card.grammar_tag && o.grammar_tag && o.grammar_tag === card.grammar_tag)
  );
  const pool = sameContext.length > 0 ? sameContext : others;
  return shuffleArray(pool)[0] || null;
}

function buildFallbackWordTokens(
  answer: string,
  card: VocabCard,
  allCards: VocabCard[]
): string[] {
  const answerWords = answer
    .replace(/[.,!?;:"]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (answerWords.length < 2) return [];
  const distractors = shuffleArray(allCards.filter((o) => o.id !== card.id))
    .slice(0, 2)
    .map((o) => o.word.split(/\s+/)[0])
    .filter(Boolean);
  return shuffleArray(answerWords.concat(distractors));
}

function localFallbackQuestion(card: VocabCard, all: VocabCard[]): RawAiQuestion {
  const type = getStageType(card.reps);
  const others = shuffleArray(all.filter((o) => o.id !== card.id));

  if (type === 'translate' && card.example) {
    const rawTokens = card.example.trim().split(/\s+/).filter(Boolean);
    if (rawTokens.length >= 2) {
      const distractors = others
        .slice(0, 2)
        .map((o) => o.word.split(/\s+/)[0])
        .filter(Boolean);
      return {
        type: 'translate',
        prompt: card.example_translation || `Terjemahkan kalimat dengan kata "${card.meaning}"`,
        sentence: card.example,
        tokens: shuffleArray(rawTokens.concat(distractors)),
        answer: card.example,
        options: [],
      };
    }
  }

  if (type === 'assemble' && card.example) {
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
    contextSentence: card.example || '',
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
  allCards: VocabCard[],
  meta: { ai: boolean; cached?: boolean; practice?: boolean; comboWord?: string }
): ReviewQuestion {
  const stageType = q.type || getStageType(card.reps);
  const difficultyLevel = getDifficultyLevel(card.reps);
  let options: string[] = [];
  if (MC_TYPES.includes(stageType) && Array.isArray(q.options) && q.options.length) {
    const ans = String(q.answer || card.meaning);
    options = shuffleArray(
      uniqueArray([ans, ...q.options.filter((o) => o !== ans)]).slice(0, 4)
    );
  } else if (Array.isArray(q.options)) {
    options = q.options;
  }

  const answerText = String(q.answer || card.meaning);
  const isFreeTranslate = difficultyLevel >= 5 && stageType === 'translate';
  const rawTokens = Array.isArray(q.tokens) ? q.tokens.filter(Boolean) : [];
  const tokens = isFreeTranslate ? [] : shuffleArray(rawTokens);
  const fallbackTokens = isFreeTranslate
    ? rawTokens.length > 0
      ? shuffleArray(rawTokens)
      : buildFallbackWordTokens(answerText, card, allCards)
    : undefined;

  const contextSentence =
    stageType === 'mc_meaning'
      ? String(q.contextSentence || q.sentence || card.example || '').trim()
      : '';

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
    difficultyLevel,
    contextSentence,
    fallbackTokens,
    comboWord: meta.comboWord || '',
    grammarTag: card.grammar_tag || '',
    prompt: q.prompt || '',
    audio: q.audio || card.word,
    sentence: q.sentence || '',
    hint: q.hint || '',
    options,
    tokens,
    answer: answerText,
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
  const rawLogId = String(searchParams.get('logId') || '').trim();
  const validLogId = UUID_RE.test(rawLogId) ? rawLogId : '';

  const activeLang = resolveActiveTargetLang(profile.target_lang);

  const [cardsRes, logStats] = await Promise.all([
    supabase
      .from('vocab_cards')
      .select('*')
      .eq('user_id', user.id)
      .eq('target_lang', activeLang),
    fetchReviewLogsForStats(supabase, user.id, activeLang, today, false),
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
      targetLang: activeLang,
      totalWords: allCards.length,
      dueToday: dueCards.length,
      overdueCount: memoryRadar.overdueCount,
      mature: matureCount,
      reviewsToday,
      streak,
      memoryRadar,
    });
  }

  let logTitle: string | null = null;
  let logMatchedCards: VocabCard[] = [];

  if (validLogId) {
    const { data: logRow } = await supabase
      .from('duolingo_logs')
      .select('id, summary_title, saved_words_json')
      .eq('id', validLogId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (logRow) {
      logTitle = String(logRow.summary_title || '').trim() || null;
      const refs = Array.isArray(logRow.saved_words_json)
        ? (logRow.saved_words_json as DuolingoSavedWordRef[])
        : [];
      const mistakeById = new Set<string>();
      const mistakeByWord = new Set<string>();
      const targetIds = new Set<string>();
      const targetWords = new Set<string>();

      for (const ref of refs) {
        const cid = String(ref?.cardId || '').trim();
        const w = String(ref?.word || '').trim().toLowerCase();
        if (cid) targetIds.add(cid);
        if (w) targetWords.add(w);
        if (ref?.fromMistake) {
          if (cid) mistakeById.add(cid);
          if (w) mistakeByWord.add(w);
        }
      }

      // Bypass due_date <= today so any Duolingo log (today or earlier) can always be drilled
      logMatchedCards = allCards
        .filter(
          (c) =>
            targetIds.has(c.id) ||
            targetWords.has(String(c.word || '').trim().toLowerCase())
        )
        .sort((a, b) => {
          const aMistake =
            mistakeById.has(a.id) ||
            mistakeByWord.has(a.word.trim().toLowerCase())
              ? 1
              : 0;
          const bMistake =
            mistakeById.has(b.id) ||
            mistakeByWord.has(b.word.trim().toLowerCase())
              ? 1
              : 0;
          if (bMistake !== aMistake) return bMistake - aMistake;
          if (a.reps !== b.reps) return a.reps - b.reps;
          return a.interval_days - b.interval_days;
        })
        .slice(0, limit);

      if (logMatchedCards.length === 0) {
        logTitle = null;
      }
    }
  }

  const sessionCards =
    logMatchedCards.length > 0
      ? logMatchedCards
      : mode === 'practice'
        ? dueCards
            .concat(
              shuffleArray(
                allCards.filter((c) => String(c.due_date).slice(0, 10) > today)
              )
            )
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
      logTitle,
      aiUsed: false,
      aiError: null,
    });
  }

  // 1. Check Question Bank Cache (match stage q_type, times_used < 2, skip Lv 6, require tokens_json for Lv 5)
  const cardIds = sessionCards.map((c) => c.id);
  const expectedTypeByCardId = new Map<string, QuestionType>(
    sessionCards.map((c) => [c.id, getStageType(c.reps)])
  );
  const levelByCardId = new Map<string, 1 | 2 | 3 | 4 | 5 | 6>(
    sessionCards.map((c) => [c.id, getDifficultyLevel(c.reps)])
  );
  const comboPartnerByCardId = new Map<string, VocabCard>();
  for (const c of sessionCards) {
    if (levelByCardId.get(c.id) === 6) {
      const partner = pickComboPartner(c, allCards);
      if (partner) comboPartnerByCardId.set(c.id, partner);
    }
  }

  const { data: cachedRows } = await supabase
    .from('question_bank')
    .select('*')
    .eq('user_id', user.id)
    .eq('target_lang', activeLang)
    .in('card_id', cardIds)
    .order('created_at', { ascending: false });

  const cachedByCardId = new Map<string, RawAiQuestion>();
  const usedBankRows: Array<{ id: string; times_used: number }> = [];

  for (const row of cachedRows || []) {
    const cid = String(row.card_id || '');
    const rowType = (row.q_type as QuestionType) || 'mc_meaning';
    const expectedType = expectedTypeByCardId.get(cid);
    const diffLevel = levelByCardId.get(cid) || 1;
    const timesUsed = Number(row.times_used) || 1;
    const hasValidLv5Tokens =
      diffLevel !== 5 ||
      (Array.isArray(row.tokens_json) && row.tokens_json.length > 0);

    if (
      cid &&
      expectedType &&
      rowType === expectedType &&
      timesUsed < 2 &&
      diffLevel < 6 &&
      hasValidLv5Tokens &&
      !cachedByCardId.has(cid)
    ) {
      cachedByCardId.set(cid, {
        id: cid,
        type: rowType,
        prompt: String(row.prompt || ''),
        contextSentence:
          rowType === 'mc_meaning' ? String(row.sentence || '') : '',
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
        times_used: timesUsed,
      });
    }
  }

  // 2. Call AI for cards without a fresh cached question (including all Lv 6 Boss Combos)
  const missingCards = sessionCards.filter((c) => !cachedByCardId.has(c.id));
  const newAiByCardId = new Map<string, RawAiQuestion>();
  let aiError: string | null = null;

  if (missingCards.length > 0 && hasAnyAiConfigured()) {
    try {
      for (let i = 0; i < missingCards.length; i += 8) {
        const chunk = missingCards.slice(i, i + 8);
        const chunkIds = new Set(chunk.map((c) => c.id));
        const prompt = buildReviewQuestionsPrompt(
          chunk.map((c) => {
            const partner = comboPartnerByCardId.get(c.id);
            return {
              id: c.id,
              word: c.word,
              meaning: c.meaning,
              example: c.example,
              type: getStageType(c.reps),
              difficultyLevel: levelByCardId.get(c.id) || 1,
              grammarTag: c.grammar_tag || '',
              notes: c.notes || '',
              ...(partner
                ? { comboWord: partner.word, comboMeaning: partner.meaning }
                : {}),
            };
          }),
          activeLang,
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
            const diffLevel = levelByCardId.get(qid) || 1;
            const normalizedQ: RawAiQuestion = { ...q, id: qid, type: resolvedType };
            newAiByCardId.set(qid, normalizedQ);

            // Cache Lv 1-5 only; Lv 6 Boss Combos are always freshly generated
            if (diffLevel < 6) {
              toCache.push({
                user_id: user.id,
                card_id: qid,
                target_lang: activeLang,
                q_type: resolvedType,
                prompt: String(q.prompt || ''),
                audio_text: String(q.audio || ''),
                sentence:
                  resolvedType === 'mc_meaning'
                    ? String(q.contextSentence || q.sentence || '')
                    : String(q.sentence || ''),
                hint: String(q.hint || ''),
                options_json: Array.isArray(q.options) ? q.options : [],
                tokens_json: Array.isArray(q.tokens) ? q.tokens : [],
                answer: String(q.answer || ''),
                explanation: String(q.explanation || ''),
                times_used: 1,
              });
            }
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
    const comboWord = comboPartnerByCardId.get(card.id)?.word;
    if (q && q.answer) {
      return decorateQuestion(card, q, allCards, {
        ai: true,
        cached: Boolean(q.cached),
        practice: mode === 'practice' && logMatchedCards.length === 0,
        comboWord,
      });
    }
    return decorateQuestion(card, localFallbackQuestion(card, allCards), allCards, {
      ai: false,
      cached: false,
      practice: mode === 'practice' && logMatchedCards.length === 0,
      comboWord,
    });
  });

  return NextResponse.json({
    questions: shuffleArray(questions),
    totalDue: dueCards.length,
    totalWords: allCards.length,
    mode,
    logTitle,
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
