import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { AppProvider } from '@/components/providers/AppContext';
import { AppShell } from '@/components/layout/AppShell';
import { fetchReviewLogsForStats } from '@/lib/review-stats';
import { todayDateString } from '@/types/database';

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

  // Fetch study sessions & review logs (scoped to active target_lang) in parallel
  const [sessionsRes, logStats] = await Promise.all([
    supabase
      .from('study_sessions')
      .select('study_date, active_seconds')
      .eq('user_id', user.id),
    fetchReviewLogsForStats(supabase, user.id, profile.target_lang, today, false),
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

  return (
    <AppProvider
      initialProfile={profile}
      initialStreak={logStats.streak}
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
