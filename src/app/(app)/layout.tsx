import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { AppProvider } from '@/components/providers/AppContext';
import { AppShell } from '@/components/layout/AppShell';
import { addDaysToDate, todayDateString } from '@/types/database';

async function AuthenticatedAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();

  if (!isConfigured || !user || !profile) {
    redirect('/login');
  }

  const today = todayDateString();

  // Fetch study sessions & review logs in parallel for initial header chips
  const [sessionsRes, logsRes] = await Promise.all([
    supabase
      .from('study_sessions')
      .select('study_date, active_seconds')
      .eq('user_id', user.id),
    supabase
      .from('review_logs')
      .select('review_date')
      .eq('user_id', user.id)
      .order('review_date', { ascending: false })
      .limit(180),
  ]);

  let todaySeconds = 0;
  let totalSeconds = 0;
  for (const row of sessionsRes.data || []) {
    const sec = Number(row.active_seconds) || 0;
    totalSeconds += sec;
    if (String(row.study_date).slice(0, 10) === today) {
      todaySeconds = sec;
    }
  }

  // Compute daily streak
  const logDays = new Set(
    (logsRes.data || []).map((l) => String(l.review_date).slice(0, 10))
  );
  let streak = 0;
  let cur = logDays.has(today) ? today : addDaysToDate(today, -1);
  while (logDays.has(cur)) {
    streak++;
    cur = addDaysToDate(cur, -1);
  }

  return (
    <AppProvider
      initialProfile={profile}
      initialStreak={streak}
      initialTodaySeconds={todaySeconds}
      initialTotalSeconds={totalSeconds}
    >
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}

function AppShellFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-duo-bg">
      <div className="text-center">
        <div className="mb-2 text-5xl">🦉</div>
        <div className="text-sm font-bold text-duo-muted">
          Memuat ruang belajarmu...
        </div>
      </div>
    </div>
  );
}

export default function AppGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<AppShellFallback />}>
      <AuthenticatedAppShell>{children}</AuthenticatedAppShell>
    </Suspense>
  );
}
