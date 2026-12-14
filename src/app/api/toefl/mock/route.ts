import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildToeflMiniMockPrompt } from '@/lib/ai/prompts';
import {
  evaluateToeflMiniMock,
  type MockAnswerRecord,
} from '@/lib/curriculum/toefl-scorer';
import { markDailyMissionSlot, recordErrorPatterns } from '@/lib/missions';
import type { ToeflMockQuestion } from '@/types/database';

const FALLBACK_MINI_MOCK: ToeflMockQuestion[] = [
  {
    id: 'm1',
    section: 'structure',
    skillTag: 'Connectors',
    question: '_____ the severe drought, the farmers managed to preserve half of their harvest.',
    options: ['Although', 'Despite', 'Because', 'Whereas'],
    answer: 'Despite',
    trick: '"the severe drought" adalah Noun Phrase tanpa verb -> wajib preposisi "Despite" (bukan Although + S + V).',
    vocabToSave: { word: 'Severe', ipa: '/səˈvɪr/', meaning: 'Parah / Berat', example: 'The region experienced a severe drought.', notes: 'Sinonim TOEFL: harsh, intense • Adj' },
  },
  {
    id: 'm2',
    section: 'structure',
    skillTag: 'Subject-Verb Agreement',
    question: 'The number of renewable energy startups in Southeast Asia _____ grown rapidly since 2022.',
    options: ['have', 'has', 'are', 'were'],
    answer: 'has',
    trick: 'Rumus wajib TOEFL: "The number of + Plural Noun" SELALU pakai Verb Tunggal ("has").',
    vocabToSave: { word: 'Renewable', ipa: '/rɪˈnuː.ə.bəl/', meaning: 'Terbarukan', example: 'Solar power is a renewable energy source.', notes: 'Adj • Sering muncul di Reading & Structure' },
  },
  {
    id: 'm3',
    section: 'structure',
    skillTag: 'Inversion',
    question: 'Not only _____ carbon emissions, but public transit also eases urban traffic congestion.',
    options: ['it reduces', 'reduces it', 'does it reduce', 'it does reduce'],
    answer: 'does it reduce',
    trick: '"Not only" di awal kalimat memicu Inversion (Auxiliary + Subject + V1 -> "does it reduce").',
    vocabToSave: { word: 'Congestion', ipa: '/kənˈdʒes.tʃən/', meaning: 'Kemacetan / Kepadatan', example: 'Better rail networks reduce traffic congestion.', notes: 'Noun • Collocation: traffic congestion' },
  },
  {
    id: 'm4',
    section: 'structure',
    skillTag: 'Reduced Clauses',
    question: '_____ in 1928, penicillin revolutionized the treatment of bacterial infections.',
    options: ['Discovering', 'Discovered', 'Was discovered', 'To discover'],
    answer: 'Discovered',
    trick: 'Subjek utamanya "penicillin" (ditemukan -> pasif), jadi Reduced Adverb Clause memakai V3 ("Discovered").',
    vocabToSave: { word: 'Revolutionize', ipa: '/ˌrev.əˈluː.ʃən.aɪz/', meaning: 'Merevolusi / Mengubah total', example: 'Antibiotics revolutionized modern medicine.', notes: 'Verb • Academic Writing' },
  },
  {
    id: 'm5',
    section: 'error',
    skillTag: 'Subject-Verb Agreement',
    question: 'Each [A] of the marine biologists studying [B] coral reefs have [C] submitted an annual report [D].',
    options: ['[A] Each', '[B] studying', '[C] have', '[D] an annual report'],
    answer: '[C] have',
    trick: 'Subjek intinya "Each" (tunggal). Abaikan frasa setelah "of", maka verb wajib "has" (bukan "have").',
    vocabToSave: { word: 'Annual', ipa: '/ˈæn.ju.əl/', meaning: 'Tahunan', example: 'They published their annual climate report.', notes: 'Sinonim TOEFL: yearly • Adj' },
  },
  {
    id: 'm6',
    section: 'error',
    skillTag: 'Parallelism',
    question: 'The new software is designed [A] to analyze data, generate charts [B], and improving [C] team collaboration [D].',
    options: ['[A] is designed', '[B] generate charts', '[C] improving', '[D] team collaboration'],
    answer: '[C] improving',
    trick: 'Parallel Structure setelah "to": analyze (V1), generate (V1), and IMPROVE (V1, bukan improving).',
    vocabToSave: { word: 'Collaboration', ipa: '/kəˌlæb.əˈreɪ.ʃən/', meaning: 'Kolaborasi / Kerja sama', example: 'Close collaboration speeds up research.', notes: 'Noun • Verb: collaborate' },
  },
  {
    id: 'm7',
    section: 'error',
    skillTag: 'Word Form',
    question: 'Volcanic ash can [A] travel hundreds of miles and serious [B] disrupt commercial [C] air travel [D].',
    options: ['[A] can', '[B] serious', '[C] commercial', '[D] air travel'],
    answer: '[B] serious',
    trick: 'Menjelaskan kata kerja "disrupt" wajib memakai Adverb ("seriously"), bukan Adjective ("serious").',
    vocabToSave: { word: 'Disrupt', ipa: '/dɪsˈrʌpt/', meaning: 'Mengganggu / Mengacaukan', example: 'Heavy storms can disrupt flight schedules.', notes: 'Verb • Noun: disruption' },
  },
  {
    id: 'm8',
    section: 'error',
    skillTag: 'Articles & Countability',
    question: 'The professor provided [A] many useful [B] informations [C] regarding the scholarship essay [D].',
    options: ['[A] provided', '[B] many useful', '[C] informations', '[D] regarding'],
    answer: '[C] informations',
    trick: '"Information" adalah Uncountable Noun — tidak pernah ditambah -s (dan pakai "much/a lot of", bukan "many").',
    vocabToSave: { word: 'Regarding', ipa: '/rɪˈɡɑːr.dɪŋ/', meaning: 'Mengenai / Terkait', example: 'I am writing regarding the research grant.', notes: 'Preposition • Sinonim: concerning, about' },
  },
  {
    id: 'm9',
    section: 'vocab',
    skillTag: 'Academic Synonym',
    question: 'The word **plausible** in "The geologist offered a plausible theory for the canyon’s formation" is closest in meaning to:',
    options: ['doubtful', 'reasonable', 'ancient', 'fragile'],
    answer: 'reasonable',
    trick: 'Plausible = masuk akal / dapat dipercaya (sinonim TOEFL: reasonable, credible, believable).',
    vocabToSave: { word: 'Plausible', ipa: '/ˈplɔː.zə.bəl/', meaning: 'Masuk akal / Kredibel', example: 'Her explanation sounded completely plausible.', notes: 'Sinonim TOEFL: credible, reasonable • Adj' },
  },
  {
    id: 'm10',
    section: 'vocab',
    skillTag: 'Academic Synonym',
    question: 'The word **mitigate** in "Wetlands help mitigate coastal flooding during tropical storms" is closest in meaning to:',
    options: ['worsen', 'lessen', 'predict', 'trigger'],
    answer: 'lessen',
    trick: 'Mitigate = mengurangi dampak buruk (sinonim TOEFL: lessen, alleviate, reduce).',
    vocabToSave: { word: 'Mitigate', ipa: '/ˈmɪt.ə.ɡeɪt/', meaning: 'Mengurangi dampak / Memitigasi', example: 'Trees mitigate urban heat islands.', notes: 'Sinonim TOEFL: lessen, alleviate • Verb' },
  },
  {
    id: 'm11',
    section: 'reading',
    skillTag: 'Main Idea',
    passageSnippet:
      'Although early astronomers assumed Venus had a mild climate beneath its thick clouds, spacecraft measurements in the 1960s revealed surface temperatures hot enough to melt lead. This extreme heat is driven by a runaway greenhouse effect caused by a dense carbon dioxide atmosphere.',
    question: 'What is the primary purpose of this passage?',
    options: [
      'To compare spacecraft designs from the 1960s',
      'To explain how scientists discovered and accounted for Venus’s extreme heat',
      'To argue that humans should colonize Venus',
      'To describe how lead is mined on other planets',
    ],
    answer: 'To explain how scientists discovered and accounted for Venus’s extreme heat',
    trick: 'Kalimat 1 membahas temuan suhu ekstrem Venus, kalimat 2 menjelaskan penyebabnya (efek rumah kaca CO2).',
    vocabToSave: { word: 'Dense', ipa: '/dens/', meaning: 'Padat / Tebal', example: 'Venus has a dense carbon dioxide atmosphere.', notes: 'Sinonim TOEFL: thick, compact • Adj' },
  },
  {
    id: 'm12',
    section: 'reading',
    skillTag: 'Reading Inference',
    passageSnippet:
      'In medieval guilds, apprentices often worked without wages for up to seven years in exchange for food, lodging, and mastery of a trade. Only after producing a "masterpiece" approved by guild leaders could an artisan open an independent workshop.',
    question: 'What can be inferred about the term "masterpiece" in medieval guilds?',
    options: [
      'It originally referred to a qualifying exam piece rather than any famous artwork.',
      'It could be purchased with wages saved during an apprenticeship.',
      'It was only required for painters and sculptors.',
      'It guaranteed immediate membership in the royal court.',
    ],
    answer: 'It originally referred to a qualifying exam piece rather than any famous artwork.',
    trick: 'Teks menyebut pengrajin baru boleh buka bengkel mandiri setelah "masterpiece" disetujui pemimpin serikat -> syarat kelulusan/uji kompetensi.',
    vocabToSave: { word: 'Independent', ipa: '/ˌɪn.dɪˈpen.dənt/', meaning: 'Mandiri / Bebas', example: 'The artisan opened an independent workshop.', notes: 'Adj • Noun: independence' },
  },
];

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

  const action = String(body.action || 'generate');

  // ACTION 1: Save completed Mini Mock into existing `toefl_attempts` table
  if (action === 'save-mock') {
    const rawRecords = Array.isArray(body.records)
      ? (body.records as MockAnswerRecord[])
      : [];
    if (rawRecords.length === 0) {
      return NextResponse.json({ error: 'Data jawaban mock kosong.' }, { status: 400 });
    }

    const summary = evaluateToeflMiniMock(rawRecords, profile.toefl_track);
    const timeSpentSeconds = Math.max(
      0,
      Math.round(Number(body.timeSpentSeconds) || 0)
    );
    const sectionKey = profile.toefl_track === 'IBT' ? 'mock_ibt' : 'mock_itp';

    const { data: attemptRow, error } = await supabase
      .from('toefl_attempts')
      .insert({
        user_id: user.id,
        target_lang: 'English',
        section: sectionKey,
        topic_tag: String(
          body.mockTitle || `Adaptive Mini Mock ${profile.toefl_track}`
        ).slice(0, 100),
        total_questions: summary.totalQuestions,
        correct_count: summary.totalCorrect,
        score_percent: summary.overallPercent,
        estimated_score: summary.estimatedScore,
        time_spent_seconds: timeSpentSeconds,
        ai_feedback_json: {
          track: profile.toefl_track,
          sectionScores: summary.sectionScores,
          weakestSkills: summary.weakestSkills,
          nextActionTip: summary.nextActionTip,
        },
      })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const missedEntries = rawRecords
      .filter((r) => !r.isCorrect && r.skillTag)
      .map((r) => ({
        grammarTag: String(r.skillTag),
        sourceModule: sectionKey,
        example: `Mini Mock (${r.section})`,
      }));

    await Promise.all([
      markDailyMissionSlot(
        supabase,
        user.id,
        'English',
        'drill_done',
        typeof body.date === 'string' ? body.date : undefined
      ),
      missedEntries.length > 0
        ? recordErrorPatterns(supabase, user.id, 'English', missedEntries)
        : Promise.resolve(),
    ]);

    return NextResponse.json({
      attempt: attemptRow,
      summary,
    });
  }

  // ACTION 2: Generate 12-question Adaptive Mini Mock in 1 AI call (with safe local fallback)
  const [errRes, vocabRes] = await Promise.all([
    supabase
      .from('error_patterns')
      .select('grammar_tag, mistake_count')
      .eq('user_id', user.id)
      .eq('target_lang', 'English')
      .order('mistake_count', { ascending: false })
      .limit(6),
    supabase
      .from('vocab_cards')
      .select('word, lapses')
      .eq('user_id', user.id)
      .eq('target_lang', 'English')
      .order('lapses', { ascending: false })
      .limit(8),
  ]);

  const weakSkills = (errRes.error ? [] : errRes.data || []).map((e) =>
    String(e.grammar_tag)
  );
  const weakWords = (vocabRes.data || []).map((v) => String(v.word));

  if (!hasAnyAiConfigured()) {
    return NextResponse.json({
      mockTitle: `Adaptive Mini TOEFL ${profile.toefl_track} Mock (Lokal)`,
      track: profile.toefl_track,
      questions: FALLBACK_MINI_MOCK,
      aiUsed: false,
    });
  }

  try {
    const prompt = buildToeflMiniMockPrompt({
      toeflTrack: profile.toefl_track,
      cefrLevel: profile.cefr_level,
      weakSkills,
      weakWords,
    });

    const generated = await generateAiJson<{
      mockTitle?: string;
      questions?: ToeflMockQuestion[];
    }>(prompt, { tier: 'standard' });

    const validQs = (generated.questions || []).filter(
      (q) =>
        q &&
        typeof q.question === 'string' &&
        Array.isArray(q.options) &&
        q.options.length === 4 &&
        typeof q.answer === 'string' &&
        q.answer.trim().length > 0
    );

    if (validQs.length < 8) {
      return NextResponse.json({
        mockTitle: `Adaptive Mini TOEFL ${profile.toefl_track} Mock`,
        track: profile.toefl_track,
        questions: FALLBACK_MINI_MOCK,
        aiUsed: false,
      });
    }

    return NextResponse.json({
      mockTitle:
        generated.mockTitle || `Adaptive Mini TOEFL ${profile.toefl_track} Mock`,
      track: profile.toefl_track,
      questions: validQs.slice(0, 12),
      aiUsed: true,
    });
  } catch {
    return NextResponse.json({
      mockTitle: `Adaptive Mini TOEFL ${profile.toefl_track} Mock (Fallback)`,
      track: profile.toefl_track,
      questions: FALLBACK_MINI_MOCK,
      aiUsed: false,
    });
  }
}
