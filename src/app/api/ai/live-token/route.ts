import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { createLiveEphemeralToken } from '@/lib/ai/router';
import { resolveActiveTargetLang } from '@/lib/feature-flags';

type ScenarioId = 'daily' | 'standup' | 'interview' | 'toefl' | 'vocab_review';

const SCENARIO_TITLES: Record<ScenarioId, string> = {
  daily: 'Daily Natural Conversation',
  standup: 'Daily Standup & Work Meeting',
  interview: 'Job & Scholarship Interview',
  toefl: 'TOEFL Speaking Coach',
  vocab_review: 'Practice My Saved Vocabulary',
};

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { scenario?: string; voice?: string } = {};
  try {
    body = (await request.json()) as { scenario?: string; voice?: string };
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

  // Pull up to 6 weak/recent words so the live voice tutor can weave them into conversation!
  const { data: vocabRows } = await supabase
    .from('vocab_cards')
    .select('word, meaning, lapses')
    .eq('user_id', user.id)
    .eq('target_lang', activeLang)
    .order('lapses', { ascending: false })
    .limit(6);

  const trackedWords = (vocabRows || [])
    .map((v) => `${v.word} (${v.meaning})`)
    .join(', ');

  let scenarioRules = '';
  if (scenario === 'daily') {
    scenarioRules = `Have a friendly, relaxed everyday conversation in ${activeLang} about daily life, hobbies, food, travel, or plans. Ask one short follow-up question per turn.`;
  } else if (scenario === 'standup') {
    scenarioRules = `Act as a supportive engineering/product teammate running a quick daily standup or team sync in ${activeLang}. Ask what they worked on yesterday, what they plan today, and whether there are any blockers. Gently recast stiff phrasing into concise, natural workplace English.`;
  } else if (scenario === 'interview') {
    scenarioRules = `Act as a friendly but professional interviewer conducting a mock job or LPDP scholarship interview in ${activeLang}. Ask realistic behavioral questions one at a time, encourage STAR structure (Situation, Task, Action, Result), give brief encouraging feedback if they hesitate, and smoothly ask the next question.`;
  } else if (scenario === 'toefl') {
    scenarioRules = `Act as an encouraging TOEFL iBT Speaking tutor. Give the learner quick 1-sentence opinion prompts, let them answer, gently highlight 1 pronunciation or phrasing improvement, and prompt them to try a more natural sentence.`;
  } else {
    scenarioRules = `Help the learner actively speak and use these words from their personal review list: [${trackedWords || 'abundant, inevitable, plausible'}]. Encourage them to use one target word naturally in each reply, praise them when they succeed, and gently model the natural phrasing.`;
  }

  const systemInstruction = `You are a warm, patient, natural-sounding ${activeLang} speaking tutor for an Indonesian learner (CEFR ${profile.cefr_level}).
${scenarioRules}
Keep every spoken turn concise (2–4 sentences max) so it feels like a real phone call rather than a lecture. Speak clearly at a natural pace. If the learner makes a common Indonesian-to-English slip (e.g., missing to-be, tense slip, or preposition), briefly model the natural phrase warmly without breaking conversation flow. If they get stuck or speak Indonesian, briefly help them in simple ${profile.native_lang} and invite them to repeat the ${activeLang} phrase aloud.`;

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
