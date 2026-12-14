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
      .from('reading_passages')
      .select('*')
      .eq('user_id', user.id)
      .eq('target_lang', profile.target_lang)
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) {
      return NextResponse.json({ passages: [] });
    }
    return NextResponse.json({ passages: data || [] });
  } catch {
    return NextResponse.json({ passages: [] });
  }
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    title?: string;
    body?: string;
    level?: string;
    source_note?: string;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const title = String(body.title || '').trim().slice(0, 140);
  const textBody = String(body.body || '').trim().slice(0, 12000);
  const level = ['A1', 'A2', 'B1', 'B2', 'C1'].includes(String(body.level || ''))
    ? String(body.level)
    : profile.cefr_level;
  const sourceNote = String(body.source_note || 'Teks Pribadi')
    .trim()
    .slice(0, 100);

  if (!title || textBody.length < 20) {
    return NextResponse.json(
      { error: 'Judul dan isi bacaan (minimal 20 karakter) wajib diisi.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('reading_passages')
    .insert({
      user_id: user.id,
      target_lang: profile.target_lang,
      level,
      title,
      body: textBody,
      source_note: sourceNote,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ passage: data });
}

export async function DELETE(request: Request) {
  const { supabase, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing passage id' }, { status: 400 });
  }

  const { error } = await supabase
    .from('reading_passages')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
