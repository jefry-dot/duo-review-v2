import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { createLiveEphemeralToken } from '@/lib/ai/router';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import type { DuolingoPattern, DuolingoSavedWordRef } from '@/types/database';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ScenarioId =
  | 'daily'
  | 'standup'
  | 'interview'
  | 'toefl'
  | 'vocab_review'
  | 'dialog_script';

interface DialogScriptTurnInput {
  speaker?: string;
  english?: string;
  indonesian?: string;
}

const SCENARIO_TITLES: Record<ScenarioId, string> = {
  daily: 'Daily Natural Conversation',
  standup: 'Daily Standup & Work Meeting',
  interview: 'Job & Scholarship Interview',
  toefl: 'TOEFL Speaking Coach',
  vocab_review: 'Practice My Saved Vocabulary',
  dialog_script: 'Dialog Roleplay Voice Call',
};

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    scenario?: string;
    voice?: string;
    logId?: string;
    useDuolingoContext?: boolean;
    dialogTitle?: string;
    dialogScript?: DialogScriptTurnInput[];
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const ALLOWED_LIVE_VOICES = new Set([
    'Puck',
    'Kore',
    'Fenrir',
    'Aoede',
    'Charon',
    'Zephyr',
    'Leda',
    'Orus',
  ]);

  const rawScenario = String(body.scenario || 'daily') as ScenarioId;
  const scenario: ScenarioId =
    rawScenario in SCENARIO_TITLES ? rawScenario : 'daily';
  const requestedVoice = String(body.voice || 'Puck').trim();
  const voice = ALLOWED_LIVE_VOICES.has(requestedVoice) ? requestedVoice : 'Puck';
  const activeLang = resolveActiveTargetLang(profile.target_lang);
  const rawLogId = String(body.logId || '').trim();
  const validLogId = UUID_RE.test(rawLogId) ? rawLogId : '';
  const shouldUseDuolingo = body.useDuolingoContext !== false;

  const isDialogScript = scenario === 'dialog_script';
  const dialogTitle = String(body.dialogTitle || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const dialogScript = Array.isArray(body.dialogScript)
    ? body.dialogScript
        .slice(0, 24)
        .map((line) => ({
          speaker: line?.speaker === 'partner' ? 'partner' : 'user',
          english: String(line?.english || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 260),
          indonesian: String(line?.indonesian || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 260),
        }))
        .filter((line) => line.english.length > 0)
    : [];

  if (isDialogScript && dialogScript.length === 0) {
    return NextResponse.json(
      { error: 'Naskah dialog masih kosong untuk latihan voice call.' },
      { status: 400 }
    );
  }

  // Pull up to 6 weak/recent words + optional Duolingo daily log context (skip for dedicated dialog_script calls)
  const [vocabRes, duolingoRes] = isDialogScript
    ? [{ data: [] }, { data: null }]
    : await Promise.all([
        supabase
          .from('vocab_cards')
          .select('word, meaning, lapses')
          .eq('user_id', user.id)
          .eq('target_lang', activeLang)
          .order('lapses', { ascending: false })
          .limit(6),
        shouldUseDuolingo
          ? validLogId
            ? supabase
                .from('duolingo_logs')
                .select('id, summary_title, patterns_json, saved_words_json')
                .eq('id', validLogId)
                .eq('user_id', user.id)
                .maybeSingle()
            : supabase
                .from('duolingo_logs')
                .select('id, summary_title, patterns_json, saved_words_json')
                .eq('user_id', user.id)
                .eq('target_lang', activeLang)
                .order('log_date', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

  const vocabRows = vocabRes.data || [];
  const trackedWords = vocabRows
    .map((v) => `${v.word} (${v.meaning})`)
    .join(', ');

  let duolingoTopic = '';
  let duolingoWords = '';
  let duolingoPatterns = '';

  const duoLog = duolingoRes.data as {
    id?: string;
    summary_title?: string;
    patterns_json?: DuolingoPattern[];
    saved_words_json?: DuolingoSavedWordRef[];
  } | null;

  if (duoLog) {
    duolingoTopic = String(duoLog.summary_title || '').trim();
    const savedRefs = Array.isArray(duoLog.saved_words_json)
      ? [...duoLog.saved_words_json]
      : [];
    savedRefs.sort(
      (a, b) => (b.fromMistake ? 1 : 0) - (a.fromMistake ? 1 : 0)
    );
    duolingoWords = savedRefs
      .slice(0, 5)
      .map((w) => (w.meaning ? `${w.word} (${w.meaning})` : w.word))
      .filter(Boolean)
      .join(', ');

    const patList = Array.isArray(duoLog.patterns_json)
      ? duoLog.patterns_json
          .slice(0, 2)
          .map((p) => p.pattern)
          .filter(Boolean)
      : [];
    duolingoPatterns = patList.join('; ');
  }

  const duolingoExtraPrompt =
    duolingoTopic && (scenario === 'vocab_review' || scenario === 'daily')
      ? ` Today's Duolingo context: Topic '${duolingoTopic}'. Target words/phrases to weave into this 1-2 minute voice chat: [${duolingoWords || trackedWords || 'abundant, inevitable'}].${
          duolingoPatterns ? ` Useful patterns: [${duolingoPatterns}].` : ''
        } Open with a warm, simple question related to '${duolingoTopic}' and naturally nudge the learner to use one target word per turn.`
      : '';

  let systemInstruction = '';

  if (isDialogScript) {
    const formattedScript = dialogScript
      .map(
        (line, idx) =>
          `${idx + 1}. ${line.speaker === 'user' ? 'LEARNER' : 'PARTNER (YOU)'}: "${line.english}"${
            line.indonesian ? ` [Indo meaning: ${line.indonesian}]` : ''
          }`
      )
      .join('\n');

    systemInstruction = `You are a warm, natural-sounding ${activeLang} conversation partner on a live 2-person voice call with an Indonesian learner (CEFR ${profile.cefr_level}).
The learner just built a custom 2-person dialog titled "${dialogTitle || 'Daily Conversation'}" and wants to practice speaking it aloud with you in real time.

REFERENCE DIALOG FLOW:
${formattedScript}

ROLEPLAY CALL RULES:
1. Play the role of PARTNER (YOU) naturally like a real friend on a phone call — warm, expressive, and conversational, never stiff or robotic.
2. Listen to what the learner says. They do NOT need to recite the LEARNER line word-for-word; accept any natural paraphrase or slight variation that matches the intended meaning, and respond smoothly with the next PARTNER beat in the dialog.
3. Keep each spoken reply concise (1–3 natural sentences) and match the energy/context of the reference dialog. Do not read out line numbers or say "Partner:".
4. If the learner gets stuck, pauses nervously, asks for help, or speaks in ${profile.native_lang}, briefly help them in simple ${profile.native_lang} with a quick prompt of the ${activeLang} phrase and warmly invite them to try saying it aloud, then continue the conversation.
5. If the learner makes a noticeable phrasing/pronunciation slip, keep the flow natural — at most gently recast it once without lecturing.
6. When all beats in the reference dialog have been covered, wrap up the call warmly in 1–2 sentences (or keep chatting briefly if they continue speaking).`;
  } else {
    let scenarioRules = '';
    if (scenario === 'daily') {
      scenarioRules = `Have a friendly, relaxed everyday conversation in ${activeLang} about daily life, hobbies, food, travel, or plans. Ask one short follow-up question per turn.${duolingoExtraPrompt}`;
    } else if (scenario === 'standup') {
      scenarioRules = `Act as a supportive engineering/product teammate running a quick daily standup or team sync in ${activeLang}. Ask what they worked on yesterday, what they plan today, and whether there are any blockers. Gently recast stiff phrasing into concise, natural workplace English.`;
    } else if (scenario === 'interview') {
      scenarioRules = `Act as a friendly but professional interviewer conducting a mock job or LPDP scholarship interview in ${activeLang}. Ask realistic behavioral questions one at a time, encourage STAR structure (Situation, Task, Action, Result), give brief encouraging feedback if they hesitate, and smoothly ask the next question.`;
    } else if (scenario === 'toefl') {
      scenarioRules = `Act as an encouraging TOEFL iBT Speaking tutor. Give the learner quick 1-sentence opinion prompts, let them answer, gently highlight 1 pronunciation or phrasing improvement, and prompt them to try a more natural sentence.`;
    } else {
      scenarioRules = `Help the learner actively speak and use these words from their personal review list: [${duolingoWords || trackedWords || 'abundant, inevitable, plausible'}]. Encourage them to use one target word naturally in each reply, praise them when they succeed, and gently model the natural phrasing.${duolingoExtraPrompt}`;
    }

    systemInstruction = `You are a warm, patient, natural-sounding ${activeLang} speaking tutor for an Indonesian learner (CEFR ${profile.cefr_level}).
${scenarioRules}
Keep every spoken turn concise (2–4 sentences max) so it feels like a real phone call rather than a lecture. Speak clearly at a natural pace. If the learner makes a common Indonesian-to-English slip (e.g., missing to-be, tense slip, or preposition), briefly model the natural phrase warmly without breaking conversation flow. If they get stuck or speak Indonesian, briefly help them in simple ${profile.native_lang} and invite them to repeat the ${activeLang} phrase aloud.`;
  }

  try {
    const tokenData = await createLiveEphemeralToken({
      systemInstruction,
      voiceName: voice,
    });

    return NextResponse.json({
      token: tokenData.token,
      model: tokenData.model,
      expireTime: tokenData.expireTime,
      scenario,
      scenarioTitle: SCENARIO_TITLES[scenario],
      trackedWords,
      duolingoTopic,
      duolingoWords,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal membuat Ephemeral Token untuk Gemini Live API.',
      },
      { status: 503 }
    );
  }
}
