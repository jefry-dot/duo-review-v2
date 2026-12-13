import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAuthenticatedContext } from '@/lib/supabase/server';

async function RootRedirect(): Promise<React.ReactNode> {
  const { user, isConfigured } = await getAuthenticatedContext();
  if (isConfigured && user) {
    redirect('/review');
  }
  redirect('/login');
  return null;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-duo-bg">
          <div className="text-center">
            <div className="mb-3 text-5xl">🦉</div>
            <div className="text-sm font-bold text-duo-muted">
              Memuat Duo-Review V2...
            </div>
          </div>
        </div>
      }
    >
      <RootRedirect />
    </Suspense>
  );
}
