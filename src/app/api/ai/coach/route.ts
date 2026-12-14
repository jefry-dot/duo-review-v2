import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson } from '@/lib/ai/router';
import { buildCoachPrompt } from '@/lib/ai/prompts';
import type { CoachMessageContent, CoachMessageRow } from '@/types/database';

function buildWelcomeMessage(targetLang: string, toeflTrack: string): CoachMessageContent {
  if (targetLang === 'Russian') {
    return {
      targetText: 'Привет! Давай учиться!',
      reading: '[pri-VYET! da-VAY u-CHIT-sya!]',
      translation: 'Halo! Ayo kita belajar!',
      tip: 'Halo! Aku Tutor Rusia Personal AI-mu. Riwayat obrolan kita otomatis tersimpan di database. Mau latihan percakapan, tanya cara baca Cyrillic, atau minta rekomendasi belajar?',
      quickReplies: [
        'Rekomendasiin gua harus belajar apa sekarang',
        'Jelaskan bedanya huruf В dan Б di Rusia',
        'Ajak gua latihan percakapan kafe singkat',
      ],
    };
  }
  if (targetLang === 'English') {
    return {
      targetText: `Ready to boost your TOEFL ${toeflTrack} score & speaking fluency?`,
      reading: `[Focus: TOEFL ${toeflTrack} · Structure, Reading, Speaking]`,
      translation: `Siap menaikkan skor TOEFL ${toeflTrack} dan kelancaran ngomongmu?`,
      tip: 'Halo! Aku Coach TOEFL & English Personal AI-mu. Aku terhubung dengan database kosakatamu dan chat ini tersimpan permanen. Mau bedah soal, tanya trik 5 detik, atau latihan percakapan?',
      quickReplies: [
        'Analisis kata tersulitku & kasih strategi belajar',
        'Kasih 1 soal jebakan TOEFL Structure sekarang',
        'Apa bedanya Although vs Despite di TOEFL?',
      ],
    };
  }
  return {
    targetText: `Siap belajar ${targetLang} hari ini?`,
    reading: `[Personal AI Coach · ${targetLang}]`,
    translation: `Mari latihan atau bedah kosakata ${targetLang} yang sedang kamu pelajari.`,
    tip: 'Riwayat obrolan ini tersimpan otomatis. Tanya grammar, arti frasa, atau latihan dialog kapan saja!',
    quickReplies: [
      'Rekomendasiin materi belajar hari ini',
      'Tes gua dengan kata yang sering salah',
      `Buat dialog pendek dalam ${targetLang}`,
    ],
  };
}

export async function GET() {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('coach_messages')
    .select('*')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = ((data || []) as CoachMessageRow[]).reverse();
  if (!rows.length) {
    return NextResponse.json({
      targetLang: profile.target_lang,
      messages: [
        {
          id: 'welcome',
          role: 'assistant',
          content_json: buildWelcomeMessage(
            profile.target_lang,
            profile.toefl_track
          ),
          created_at: new Date().toISOString(),
        },
      ],
    });
  }

  return NextResponse.json({
    targetLang: profile.target_lang,
    messages: rows,
  });
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { message?: string } = {};
  try {
    body = (await request.json()) as { message?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const userMessage = String(body.message || '').trim();
  if (!userMessage) {
    return NextResponse.json(
      { error: 'Pesan tidak boleh kosong.' },
      { status: 400 }
    );
  }

  const [cardsRes, recentMsgsRes] = await Promise.all([
    supabase
      .from('vocab_cards')
      .select('word, meaning, lapses')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang),
    supabase
      .from('coach_messages')
      .select('role, content_json')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  const allCards = cardsRes.data || [];
  const weakWords = allCards
    .filter((c) => (Number(c.lapses) || 0) > 0)
    .sort((a, b) => (Number(b.lapses) || 0) - (Number(a.lapses) || 0))
    .slice(0, 6)
    .map((c) => `${c.word} (${c.meaning})`);

  const history = (recentMsgsRes.data || [])
    .reverse()
    .map((m) => {
      const content = (m.content_json || {}) as CoachMessageContent;
      return {
        role: String(m.role),
        text: content.text || content.targetText || content.tip || '',
      };
    });

  try {
    const prompt = buildCoachPrompt({
      targetLang: profile.target_lang,
      cefrLevel: profile.cefr_level,
      toeflTrack: profile.toefl_track,
      userMessage,
      weakWords,
      totalWords: allCards.length,
      history,
    });

    const aiReply = await generateAiJson<CoachMessageContent>(prompt, {
      tier: 'standard',
    });

    const assistantContent: CoachMessageContent = {
      targetText: String(aiReply.targetText || ''),
      reading: String(aiReply.reading || ''),
      translation: String(aiReply.translation || ''),
      tip: String(aiReply.tip || ''),
      quickReplies: Array.isArray(aiReply.quickReplies)
        ? aiReply.quickReplies.map(String).slice(0, 3)
        : [],
    };

    // Persist user & assistant messages only after AI succeeds so failed calls never orphan user rows
    const { data: savedUserMsg } = await supabase
      .from('coach_messages')
      .insert({
        user_id: user.id,
        target_lang: profile.target_lang,
        role: 'user',
        content_json: { text: userMessage },
      })
      .select('*')
      .single();

    const { data: savedBotMsg } = await supabase
      .from('coach_messages')
      .insert({
        user_id: user.id,
        target_lang: profile.target_lang,
        role: 'assistant',
        content_json: assistantContent,
      })
      .select('*')
      .single();

    return NextResponse.json({
      userMessage: savedUserMsg,
      assistantMessage: savedBotMsg || {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        content_json: assistantContent,
        created_at: new Date().toISOString(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Coach AI sedang sibuk. Coba lagi sebentar ya.',
      },
      { status: 503 }
    );
  }
}

export async function DELETE() {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await supabase
    .from('coach_messages')
    .delete()
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang);

  return NextResponse.json({
    cleared: true,
    welcome: {
      id: 'welcome',
      role: 'assistant',
      content_json: buildWelcomeMessage(
        profile.target_lang,
        profile.toefl_track
      ),
      created_at: new Date().toISOString(),
    },
  });
}
