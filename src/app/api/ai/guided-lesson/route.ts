import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildGuidedLessonPrompt } from '@/lib/ai/prompts';
import { markDailyMissionSlot } from '@/lib/missions';

interface GuidedItem {
  word: string;
  meaning: string;
  ipa: string;
  notes: string;
  example: string;
  exampleTranslation: string;
  tip: string;
}

interface GuidedQuiz {
  question: string;
  options: string[];
  answer: string;
  trick: string;
}

interface GuidedLessonResponse {
  lessonTitle: string;
  conceptSummary: string;
  keyFormula: string;
  items: GuidedItem[];
  quiz: GuidedQuiz[];
}

export async function GET() {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data } = await supabase
    .from('module_progress')
    .select('module_id, completed, quiz_passed, best_score')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang);

  return NextResponse.json({ progress: data || [] });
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

  // Save module completion progress (preserve highest best_score & passed state)
  if (body.action === 'complete') {
    const moduleId = String(body.moduleId || '').trim();
    const score = Math.min(100, Math.max(0, Math.round(Number(body.score) || 0)));
    if (moduleId) {
      const { data: existing } = await supabase
        .from('module_progress')
        .select('best_score, quiz_passed')
        .eq('user_id', user.id)
        .eq('target_lang', profile.target_lang)
        .eq('module_id', moduleId)
        .maybeSingle();

      const bestScore = Math.max(Number(existing?.best_score) || 0, score);
      const quizPassed = Boolean(existing?.quiz_passed) || score >= 60;

      await supabase.from('module_progress').upsert(
        {
          user_id: user.id,
          target_lang: profile.target_lang,
          module_id: moduleId,
          completed: true,
          quiz_passed: quizPassed,
          best_score: bestScore,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,target_lang,module_id' }
      );
    }
    await markDailyMissionSlot(
      supabase,
      user.id,
      profile.target_lang,
      'drill_done',
      typeof body.date === 'string' ? body.date : undefined
    );
    return NextResponse.json({ saved: true });
  }

  const topic = String(body.topic || body.title || '').trim() || 'Materi Inti Pilihan';
  const presetItems = Array.isArray(body.presetItems)
    ? (body.presetItems as Array<{
        word: string;
        meaning: string;
        ipa?: string;
        notes?: string;
        example?: string;
        exampleTranslation?: string;
      }>)
    : null;

  const { data: vocabRows } = await supabase
    .from('vocab_cards')
    .select('word')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang)
    .limit(80);

  const existingWords = (vocabRows || []).map((v) => String(v.word));

  const buildLocalFallback = (): GuidedLessonResponse | null => {
    if (!presetItems?.length) return null;
    return {
      lessonTitle: String(body.title || topic),
      conceptSummary: `Materi pembelajaran ${topic}. Pelajari kosakata, fonetik, arti, dan contoh kalimat pada setiap slide berikut, lalu uji pemahamanmu di kuis latihan!`,
      keyFormula:
        'Perhatikan konteks kalimat, fungsi gramatikal, serta sinonim atau cara baca pada tiap item materi.',
      items: presetItems.map((p) => ({
        word: p.word,
        meaning: p.meaning,
        ipa: p.ipa || '',
        notes: p.notes || '',
        example: p.example || '',
        exampleTranslation: p.exampleTranslation || '',
        tip: p.notes || '',
      })),
      quiz: presetItems.slice(0, 4).map((p) => {
        const distractors = presetItems
          .filter((x) => x.word !== p.word)
          .map((x) => x.meaning);
        const options = [p.meaning, ...distractors]
          .slice(0, 4)
          .sort(() => Math.random() - 0.5);
        return {
          question: `Manakah arti atau makna yang paling tepat untuk "${p.word}"?`,
          options,
          answer: p.meaning,
          trick: `Ingat: "${p.word}" berarti ${p.meaning}.${p.notes ? ` (${p.notes})` : ''}`,
        };
      }),
    };
  };

  let raw: Partial<GuidedLessonResponse> | null = null;

  if (hasAnyAiConfigured()) {
    try {
      const prompt = buildGuidedLessonPrompt({
        topic,
        targetLang: profile.target_lang,
        nativeLang: profile.native_lang,
        cefrLevel: profile.cefr_level,
        toeflTrack: profile.toefl_track,
        existingWords,
        presetItems,
      });
      raw = await generateAiJson<Partial<GuidedLessonResponse>>(prompt, {
        tier: 'standard',
      });
    } catch {
      raw = buildLocalFallback();
      if (!raw) {
        return NextResponse.json(
          {
            error:
              'Layanan AI sedang sibuk. Coba pilih salah satu Paket Materi Siap Pakai di bawah (jalan 100% lokal) atau coba lagi sebentar.',
          },
          { status: 503 }
        );
      }
    }
  } else {
    raw = buildLocalFallback();
    if (!raw) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEYS belum diatur untuk topik bebas. Kamu tetap bisa belajar lewat Paket Materi Siap Pakai di bawah!',
        },
        { status: 503 }
      );
    }
  }

  const sourceItems =
    Array.isArray(raw.items) && raw.items.length > 0
      ? raw.items
      : presetItems || [];

  const items: GuidedItem[] = sourceItems
    .map((it) => ({
      word: String(it.word || '').trim(),
      meaning: String(it.meaning || '').trim(),
      ipa: String((it as { ipa?: string }).ipa || '').trim(),
      notes: String(it.notes || '').trim(),
      example: String(it.example || '').trim(),
      exampleTranslation: String(
        (it as { exampleTranslation?: string; exampleTr?: string })
          .exampleTranslation ||
          (it as { exampleTr?: string }).exampleTr ||
          ''
      ).trim(),
      tip: String((it as { tip?: string }).tip || '').trim(),
    }))
    .filter((i) => i.word);

  const rawQuiz = Array.isArray(raw.quiz) ? raw.quiz : [];
  const quiz: GuidedQuiz[] = rawQuiz.map((q, idx) => {
    const fb = items[idx % Math.max(1, items.length)] || {
      word: topic,
      meaning: 'Benar',
    };
    const qText =
      String(q.question || '').trim() ||
      `Manakah arti atau penggunaan yang tepat untuk "${fb.word}"?`;
    const opts =
      Array.isArray(q.options) && q.options.length >= 2
        ? q.options.map((o) => String(o))
        : [fb.meaning || 'Benar', 'Pilihan B', 'Pilihan C', 'Pilihan D'];
    const ans = opts.includes(String(q.answer)) ? String(q.answer) : opts[0];
    return {
      question: qText,
      options: opts,
      answer: ans,
      trick: String(q.trick || `Ingat: ${fb.word} = ${fb.meaning}`),
    };
  });

  return NextResponse.json({
    lessonTitle: String(raw.lessonTitle || body.title || topic),
    conceptSummary: String(
      raw.conceptSummary ||
        `Mari kuasai konsep dan penggunaan inti dari ${topic} secara bertahap.`
    ),
    keyFormula: String(
      raw.keyFormula ||
        'Perhatikan konteks kalimat dan kata kunci utama pada setiap contoh.'
    ),
    items,
    quiz,
  });
}
