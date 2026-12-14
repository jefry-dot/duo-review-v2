import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { recordErrorPatterns, type ErrorPatternInput } from '@/lib/missions';

export async function GET() {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('error_patterns')
    .select('*')
    .eq('user_id', user.id)
    .eq('target_lang', profile.target_lang)
    .order('mistake_count', { ascending: false })
    .order('last_seen_at', { ascending: false })
    .limit(12);

  if (error) {
    // Graceful empty list if migration hasn't been applied yet
    return NextResponse.json({ patterns: [] });
  }

  return NextResponse.json({ patterns: data || [] });
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    grammarTag?: string;
    sourceModule?: string;
    example?: string;
    entries?: ErrorPatternInput[];
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const entries: ErrorPatternInput[] = Array.isArray(body.entries)
    ? body.entries
    : body.grammarTag
      ? [
          {
            grammarTag: body.grammarTag,
            sourceModule: body.sourceModule || 'general',
            example: body.example || '',
          },
        ]
      : [];

  if (!entries.length) {
    return NextResponse.json({ ok: true, recorded: 0 });
  }

  await recordErrorPatterns(supabase, user.id, profile.target_lang, entries);
  return NextResponse.json({ ok: true, recorded: entries.length });
}
