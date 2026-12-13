import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { todayDateString } from '@/types/database';

export async function GET() {
  const { supabase, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const today = todayDateString();
  const { data, error } = await supabase
    .from('study_sessions')
    .select('study_date, active_seconds')
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let todaySeconds = 0;
  let totalSeconds = 0;
  for (const row of data || []) {
    const secs = Number(row.active_seconds) || 0;
    totalSeconds += secs;
    if (String(row.study_date).slice(0, 10) === today) {
      todaySeconds = secs;
    }
  }

  return NextResponse.json({ todaySeconds, totalSeconds });
}

export async function POST(request: Request) {
  const { supabase, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { date?: string; delta?: number } = {};
  try {
    body = (await request.json()) as { date?: string; delta?: number };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const pDate =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : todayDateString();
  const pDelta = Math.min(300, Math.max(0, Math.floor(Number(body.delta) || 0)));

  if (pDelta === 0) {
    return NextResponse.json({ todaySeconds: 0 });
  }

  const { data: newToday, error: rpcError } = await supabase.rpc(
    'increment_study_seconds',
    {
      p_date: pDate,
      p_delta: pDelta,
    }
  );

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 500 });
  }

  const { data: allRows } = await supabase
    .from('study_sessions')
    .select('active_seconds')
    .eq('user_id', user.id);

  const totalSeconds = (allRows || []).reduce(
    (sum, r) => sum + (Number(r.active_seconds) || 0),
    0
  );

  return NextResponse.json({
    todaySeconds: Number(newToday) || pDelta,
    totalSeconds,
  });
}
