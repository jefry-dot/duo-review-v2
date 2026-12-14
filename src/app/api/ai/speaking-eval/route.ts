import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import {
  generateMultimodalAudioJson,
  transcribeAudioVerbatim,
} from '@/lib/ai/router';
import { buildSpeakingEvalPrompt } from '@/lib/ai/prompts';
import { markDailyMissionSlot, recordErrorPatterns } from '@/lib/missions';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import { LANGS_VOICE } from '@/types/database';

interface SpeakingEvalResponse {
  transcript: string;
  overallScore: number;
  toeflSpeakingScore: number;
  pronunciationScore: number;
  fluencyScore: number;
  grammarScore: number;
  fillerWords: string[];
  pronunciationIssues: Array<{
    word: string;
    heardAs: string;
    correctIpa: string;
    tip: string;
  }>;
  grammarCorrections: Array<{
    spoken: string;
    natural: string;
    reason: string;
    grammarTag?: string;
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
  nativeVersion: string;
  coachSummary: string;
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let audioBase64 = '';
  let mimeType = 'audio/webm';
  let mode: 'shadowing' | 'toefl_speaking' | 'free' = 'toefl_speaking';
  let promptText = '';
  let targetSentence = '';
  let topicTag = '';
  let evalLang = '';
  let durationSeconds = 0;
  let clientDate: string | undefined;

  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const audioFile = formData.get('audio');
    if (!(audioFile instanceof Blob) || audioFile.size === 0) {
      return NextResponse.json(
        { error: 'Rekaman suara kosong. Pastikan mikrofon aktif dan coba lagi.' },
        { status: 400 }
      );
    }
    if (audioFile.size > 12 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Ukuran rekaman terlalu besar (maks 12 MB).' },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await audioFile.arrayBuffer());
    audioBase64 = buf.toString('base64');
    mimeType = audioFile.type || 'audio/webm';
    const rawMode = String(formData.get('mode') || 'toefl_speaking');
    mode =
      rawMode === 'shadowing' || rawMode === 'free'
        ? rawMode
        : 'toefl_speaking';
    promptText = String(formData.get('promptText') || '');
    targetSentence = String(formData.get('targetSentence') || '');
    topicTag = String(formData.get('topicTag') || mode);
    evalLang = String(formData.get('evalLang') || '').trim();
    durationSeconds = Math.max(0, Math.round(Number(formData.get('durationSeconds')) || 0));
    const rawDate = formData.get('date');
    if (typeof rawDate === 'string' && rawDate.trim()) {
      clientDate = rawDate.trim();
    }
  } else {
    try {
      const body = (await request.json()) as Record<string, unknown>;
      audioBase64 = String(body.audioBase64 || '');
      mimeType = String(body.mimeType || 'audio/webm');
      const rawMode = String(body.mode || 'toefl_speaking');
      mode =
        rawMode === 'shadowing' || rawMode === 'free'
          ? rawMode
          : 'toefl_speaking';
      promptText = String(body.promptText || '');
      targetSentence = String(body.targetSentence || '');
      topicTag = String(body.topicTag || mode);
      evalLang = String(body.evalLang || '').trim();
      durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds) || 0));
      if (typeof body.date === 'string' && body.date.trim()) {
        clientDate = body.date.trim();
      }
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }
  }

  if (!audioBase64) {
    return NextResponse.json(
      { error: 'Data audio tidak ditemukan.' },
      { status: 400 }
    );
  }

  const resolvedLang =
    mode === 'toefl_speaking'
      ? 'English'
      : resolveActiveTargetLang(evalLang || profile.target_lang);

  try {
    // Step 1: Verbatim transcription via gemini-3.5-transcribe (captures um/uh/disfluencies)
    const langCode = LANGS_VOICE[resolvedLang] || 'en-US';
    const verbatimTranscript = await transcribeAudioVerbatim(
      audioBase64,
      mimeType,
      langCode
    );

    // Step 2: Multimodal pronunciation, fluency & grammar evaluation via gemini-3.8-flash
    const evalPrompt = buildSpeakingEvalPrompt({
      mode,
      promptText: promptText || 'Speak clearly and naturally.',
      targetSentence: targetSentence || undefined,
      verbatimTranscript: verbatimTranscript || undefined,
      targetLang: resolvedLang,
      cefrLevel: profile.cefr_level,
    });

    const evaluation = await generateMultimodalAudioJson<SpeakingEvalResponse>(
      evalPrompt,
      audioBase64,
      mimeType
    );

    const overall = Math.max(
      0,
      Math.min(100, Math.round(Number(evaluation.overallScore) || 70))
    );
    const toeflScore = Math.max(
      0,
      Math.min(30, Math.round(Number(evaluation.toeflSpeakingScore) || Math.round(overall * 0.3)))
    );
    const pronunciationScore = Math.max(
      0,
      Math.min(100, Math.round(Number(evaluation.pronunciationScore) || overall))
    );
    const fluencyScore = Math.max(
      0,
      Math.min(100, Math.round(Number(evaluation.fluencyScore) || overall))
    );
    const grammarScore = Math.max(
      0,
      Math.min(100, Math.round(Number(evaluation.grammarScore) || overall))
    );
    const fillerWords = Array.isArray(evaluation.fillerWords)
      ? evaluation.fillerWords
      : [];
    const pronunciationIssues = Array.isArray(evaluation.pronunciationIssues)
      ? evaluation.pronunciationIssues
      : [];
    const grammarCorrections = Array.isArray(evaluation.grammarCorrections)
      ? evaluation.grammarCorrections
      : [];
    const suggestedCards = Array.isArray(evaluation.suggestedCards)
      ? evaluation.suggestedCards
          .filter((c) => c && typeof c.word === 'string' && c.word.trim())
          .slice(0, 3)
      : [];

    await supabase.from('toefl_attempts').insert({
      user_id: user.id,
      target_lang: resolvedLang,
      section: mode === 'shadowing' ? 'shadowing' : 'speaking',
      topic_tag: topicTag.slice(0, 100),
      total_questions: 1,
      correct_count: overall >= 70 ? 1 : 0,
      score_percent: overall,
      estimated_score: toeflScore,
      time_spent_seconds: durationSeconds,
      ai_feedback_json: {
        pronunciationScore,
        fluencyScore,
        grammarScore,
        fillerWords,
      },
    });

    const speakingErrorEntries = [
      ...grammarCorrections
        .filter((g) => g && g.grammarTag)
        .map((g) => ({
          grammarTag: String(g.grammarTag),
          sourceModule: mode === 'shadowing' ? 'shadowing' : 'speaking',
          example: `${g.spoken} -> ${g.natural}`,
        })),
      ...pronunciationIssues.slice(0, 2).map((p) => ({
        grammarTag: 'Pronunciation',
        sourceModule: mode === 'shadowing' ? 'shadowing' : 'speaking',
        example: `${p.word} ${p.correctIpa || ''}`.trim(),
      })),
    ];
    await Promise.all([
      markDailyMissionSlot(supabase, user.id, resolvedLang, 'output_done', clientDate),
      speakingErrorEntries.length > 0
        ? recordErrorPatterns(
            supabase,
            user.id,
            resolvedLang,
            speakingErrorEntries
          )
        : Promise.resolve(),
    ]);

    return NextResponse.json({
      verbatimTranscript: verbatimTranscript || evaluation.transcript || '',
      evaluation: {
        ...evaluation,
        overallScore: overall,
        toeflSpeakingScore: toeflScore,
        pronunciationScore,
        fluencyScore,
        grammarScore,
        fillerWords,
        pronunciationIssues,
        grammarCorrections,
        suggestedCards,
        nativeVersion: String(evaluation.nativeVersion || ''),
        coachSummary: String(evaluation.coachSummary || ''),
        transcript: evaluation.transcript || verbatimTranscript || '',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengevaluasi rekaman suara.',
      },
      { status: 503 }
    );
  }
}
