import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { getGeminiApiKeys, getGroqApiKeys } from '@/lib/ai/router';
import { ENABLE_MULTILANG, resolveActiveTargetLang } from '@/lib/feature-flags';
import {
  CEFR_LEVELS,
  LEARNING_TRACKS,
  SUPPORTED_LANGUAGES,
  TOEFL_TRACKS,
} from '@/types/database';

export async function GET() {
  const { profile, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const hasGemini = getGeminiApiKeys().length > 0;
  const hasGroq = getGroqApiKeys().length > 0;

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
    ENABLE_MULTILANG &&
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
  if (
    typeof body.learning_track === 'string' &&
    (LEARNING_TRACKS as string[]).includes(body.learning_track)
  ) {
    updates.learning_track = body.learning_track;
  }
  if (body.target_score === null || body.target_score === '') {
    updates.target_score = null;
  } else if (typeof body.target_score === 'number' && Number.isFinite(body.target_score)) {
    updates.target_score = Math.min(677, Math.max(10, Math.round(body.target_score)));
  }
  if (body.target_date === null || body.target_date === '') {
    updates.target_date = null;
  } else if (
    typeof body.target_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.target_date.trim())
  ) {
    updates.target_date = body.target_date.trim();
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
    profile: {
      ...data,
      target_lang: resolveActiveTargetLang(data.target_lang),
      email: user.email,
    },
  });
}
