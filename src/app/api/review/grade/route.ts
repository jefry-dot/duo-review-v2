import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { calculateSM2, levenshteinDistance, normText } from '@/lib/sm2';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildGradeAnswerPrompt } from '@/lib/ai/prompts';
import { addDaysToDate, resolveClientDate } from '@/types/database';

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const action = String(body.action || 'submit');

  // ACTION 1: Check free-text or word-bank answer (exact -> Levenshtein -> AI semantic grading)
  if (action === 'check') {
    const q = (body.question || {}) as Record<string, string>;
    const userAnswer = String(body.userAnswer || '').trim();
    const ua = normText(userAnswer);
    const ref = normText(q.answer);

    if (!ua) {
      return NextResponse.json({
        correct: false,
        feedback: 'Jawaban masih kosong.',
      });
    }
    if (ua === ref) {
      return NextResponse.json({
        correct: true,
        feedback: 'Tepat sekali! 🎉',
      });
    }
    if (
      q.type !== 'translate' &&
      ref.length > 4 &&
      levenshteinDistance(ua, ref) <= 1
    ) {
      return NextResponse.json({
        correct: true,
        feedback: `Hampir sempurna, hanya sedikit typo. Ejaan tepat: ${q.answer}`,
      });
    }

    if (!hasAnyAiConfigured()) {
      return NextResponse.json({
        correct: false,
        feedback: `Referensi jawaban: ${q.answer}`,
      });
    }

    try {
      const prompt = buildGradeAnswerPrompt({
        type: String(q.type || 'translate'),
        prompt: String(q.prompt || ''),
        sentence: String(q.sentence || ''),
        hint: String(q.hint || ''),
        word: String(q.word || ''),
        comboWord: String(q.comboWord || ''),
        answer: String(q.answer || ''),
        userAnswer,
        targetLang: profile.target_lang,
        nativeLang: profile.native_lang,
      });

      const res = await generateAiJson<{ correct?: boolean; feedback?: string }>(
        prompt,
        { tier: 'fast' }
      );
      return NextResponse.json({
        correct: Boolean(res.correct),
        feedback: res.feedback || `Referensi: ${q.answer}`,
      });
    } catch {
      return NextResponse.json({
        correct: false,
        feedback: `Referensi jawaban: ${q.answer}`,
      });
    }
  }

  // ACTION 2: Submit SM-2 Grade & persist to vocab_cards + review_logs
  const cardId = String(body.cardId || '').trim();
  const grade = Number(body.grade);
  const questionType = String(body.questionType || 'mc_meaning');
  const isCorrect = Boolean(body.isCorrect);
  const usedWordBankHelp = Boolean(body.usedWordBankHelp);

  if (!cardId || ![1, 3, 4, 5].includes(grade)) {
    return NextResponse.json(
      { error: 'cardId dan grade (1, 3, 4, 5) wajib valid.' },
      { status: 400 }
    );
  }

  const { data: card, error: fetchErr } = await supabase
    .from('vocab_cards')
    .select('*')
    .eq('id', cardId)
    .eq('user_id', user.id)
    .single();

  if (fetchErr || !card) {
    return NextResponse.json(
      { error: 'Kartu kosakata tidak ditemukan.' },
      { status: 404 }
    );
  }

  const sm2 = calculateSM2(card, grade, { holdLevel: usedWordBankHelp });
  const today = resolveClientDate(body.date);
  const nextDue = addDaysToDate(today, sm2.interval);

  const [updateRes, logRes] = await Promise.all([
    supabase
      .from('vocab_cards')
      .update({
        reps: sm2.reps,
        ef: sm2.ef,
        interval_days: sm2.interval,
        due_date: nextDue,
        last_review: today,
        lapses: sm2.lapses,
        total_reviews: (Number(card.total_reviews) || 0) + 1,
        correct_count: (Number(card.correct_count) || 0) + (isCorrect ? 1 : 0),
      })
      .eq('id', cardId)
      .eq('user_id', user.id),
    supabase.from('review_logs').insert({
      user_id: user.id,
      card_id: cardId,
      target_lang: String(card.target_lang || profile.target_lang),
      word: String(card.word),
      q_type: questionType,
      is_correct: isCorrect,
      grade,
      interval_after: sm2.interval,
      review_date: today,
    }),
  ]);

  if (updateRes.error) {
    return NextResponse.json(
      { error: updateRes.error.message },
      { status: 500 }
    );
  }
  if (logRes.error) {
    console.error('[Review Grade] Log insert failed:', logRes.error.message);
  }

  return NextResponse.json({
    interval: sm2.interval,
    due: nextDue,
    reps: sm2.reps,
    ef: sm2.ef,
  });
}
