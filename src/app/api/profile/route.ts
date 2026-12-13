import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { CEFR_LEVELS, SUPPORTED_LANGUAGES, TOEFL_TRACKS } from '@/types/database';

export async function GET() {
  const { profile, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const hasGemini = Boolean(
    process.env.GEMINI_API_KEYS?.trim() || process.env.GEMINI_API_KEY?.trim()
  );
  const hasGroq = Boolean(
    process.env.GROQ_API_KEYS?.trim() || process.env.GROQ_API_KEY?.trim()
  );

  return NextResponse.json({
    profile,
    aiStatus: {
      hasGemini,
      hasGroq,
      active: hasGemini || hasGroq,
    },
  });
}

export async function PATCH(request: Request) {
  const { supabase, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (
    typeof body.target_lang === 'string' &&
    SUPPORTED_LANGUAGES.includes(body.target_lang.trim())
  ) {
    updates.target_lang = body.target_lang.trim();
  }
  if (typeof body.native_lang === 'string' && body.native_lang.trim()) {
    updates.native_lang = body.native_lang.trim().slice(0, 40);
  }
  if (
    typeof body.cefr_level === 'string' &&
    (CEFR_LEVELS as string[]).includes(body.cefr_level)
  ) {
    updates.cefr_level = body.cefr_level;
  }
  if (
    typeof body.toefl_track === 'string' &&
    (TOEFL_TRACKS as string[]).includes(body.toefl_track)
  ) {
    updates.toefl_track = body.toefl_track;
  }
  if (typeof body.daily_goal_minutes === 'number') {
    const mins = Math.min(240, Math.max(5, Math.round(body.daily_goal_minutes)));
    updates.daily_goal_minutes = mins;
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    profile: { ...data, email: user.email },
  });
}
