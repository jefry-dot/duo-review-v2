import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';

export async function GET() {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data, error } = await supabase
      .from('lesson_checkpoints')
      .select('*')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      // Graceful fallback if Fase 2 migration hasn't been applied yet
      return NextResponse.json({ checkpoint: null });
    }

    return NextResponse.json({ checkpoint: data || null });
  } catch {
    return NextResponse.json({ checkpoint: null });
  }
}

export async function PUT(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    lessonKey?: string;
    moduleId?: string;
    lessonTitle?: string;
    currentStep?: number;
    slideIdx?: number;
    quizIdx?: number;
    quizScore?: number;
    payload?: Record<string, unknown>;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const lessonKey = String(body.lessonKey || body.moduleId || body.lessonTitle || '')
    .trim()
    .slice(0, 120);
  if (!lessonKey) {
    return NextResponse.json({ error: 'lessonKey wajib diisi.' }, { status: 400 });
  }

  const currentStep = body.currentStep === 3 ? 3 : 2;
  const slideIdx = Math.max(0, Math.round(Number(body.slideIdx) || 0));
  const quizIdx = Math.max(0, Math.round(Number(body.quizIdx) || 0));
  const quizScore = Math.max(0, Math.round(Number(body.quizScore) || 0));

  try {
    const { data, error } = await supabase
      .from('lesson_checkpoints')
      .upsert(
        {
          user_id: user.id,
          target_lang: profile.target_lang,
          lesson_key: lessonKey,
          module_id: String(body.moduleId || '').slice(0, 80),
          lesson_title: String(body.lessonTitle || '').slice(0, 160),
          current_step: currentStep,
          slide_idx: slideIdx,
          quiz_idx: quizIdx,
          quiz_score: quizScore,
          payload_json:
            body.payload && typeof body.payload === 'object' ? body.payload : {},
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,target_lang,lesson_key' }
      )
      .select('id, lesson_key, current_step, slide_idx, quiz_idx, updated_at')
      .single();

    if (error) {
      return NextResponse.json({ saved: false });
    }
    return NextResponse.json({ saved: true, checkpoint: data });
  } catch {
    return NextResponse.json({ saved: false });
  }
}

export async function DELETE(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const lessonKey = searchParams.get('lessonKey');

  try {
    let query = supabase
      .from('lesson_checkpoints')
      .delete()
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang);

    if (lessonKey) {
      query = query.eq('lesson_key', lessonKey);
    }

    await query;
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ deleted: false });
  }
}
