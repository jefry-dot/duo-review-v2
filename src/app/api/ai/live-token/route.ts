import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { createLiveEphemeralToken } from '@/lib/ai/router';

type ScenarioId = 'daily' | 'interview' | 'toefl' | 'vocab_review';

const SCENARIO_TITLES: Record<ScenarioId, string> = {
  daily: 'Daily Natural Conversation',
  interview: 'Job & Scholarship Interview',
  toefl: 'TOEFL Speaking Coach',
  vocab_review: 'Practice My Saved Vocabulary',
};

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { scenario?: string; voice?: string } = {};
  try {
    body = (await request.json()) as { scenario?: string; voice?: string };
  } catch {
    body = {};
  }

  const rawScenario = String(body.scenario || 'daily') as ScenarioId;
  const scenario: ScenarioId =
    rawScenario in SCENARIO_TITLES ? rawScenario : 'daily';
  const voice = String(body.voice || 'Puck');

  // Pull up to 6 weak/recent words so the live voice tutor can weave them into conversation!
  const { data: vocabRows } = await supabase
    .from('vocab_cards')
    .select('word, meaning, lapses')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang)
    .order('lapses', { ascending: false })
    .limit(6);

  const trackedWords = (vocabRows || [])
    .map((v) => `${v.word} (${v.meaning})`)
    .join(', ');

  let scenarioRules = '';
  if (scenario === 'daily') {
    scenarioRules = `Have a friendly, relaxed everyday conversation in ${profile.target_lang} about daily life, hobbies, food, travel, or plans. Ask one short follow-up question per turn.`;
  } else if (scenario === 'interview') {
    scenarioRules = `Act as a friendly but professional interviewer conducting a mock job or scholarship interview in ${profile.target_lang}. Ask realistic behavioral questions one at a time, listen carefully, give brief encouraging feedback if they hesitate, and smoothly ask the next question.`;
  } else if (scenario === 'toefl') {
    scenarioRules = `Act as an encouraging TOEFL iBT Speaking tutor. Give the learner quick 1-sentence opinion prompts, let them answer, gently highlight 1 pronunciation or phrasing improvement, and prompt them to try a more natural sentence.`;
  } else {
    scenarioRules = `Help the learner actively speak and use these words from their personal review list: [${trackedWords || 'abundant, inevitable, plausible'}]. Encourage them to use one target word naturally in each reply, praise them when they succeed, and gently model the natural phrasing.`;
  }

  const systemInstruction = `You are a warm, patient, natural-sounding ${profile.target_lang} speaking tutor for an Indonesian learner (CEFR ${profile.cefr_level}).
${scenarioRules}
Keep every spoken turn concise (2–4 sentences max) so it feels like a real phone call rather than a lecture. Speak clearly at a natural pace. If the learner gets stuck or speaks Indonesian, briefly help them in simple ${profile.native_lang} and invite them to repeat the ${profile.target_lang} phrase aloud.`;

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
      targetLang: profile.target_lang,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memulai sesi Live Voice AI.',
      },
      { status: 503 }
    );
  }
}
