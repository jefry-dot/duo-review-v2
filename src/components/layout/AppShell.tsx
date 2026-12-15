'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu, RefreshCw, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { ENABLE_MULTILANG } from '@/lib/feature-flags';
import { formatStudyDuration } from '@/types/database';

interface NavItem {
  href: string;
  emoji: string;
  label: string;
  badge?: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const {
    profile,
    streak,
    todaySeconds,
    totalSeconds,
    advancedMode,
    refreshStudyTime,
  } = useAppContext();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isRussian = ENABLE_MULTILANG && profile.target_lang === 'Russian';
  const isEnglish = !ENABLE_MULTILANG || profile.target_lang === 'English';

  const simpleNavItems: NavItem[] = [
    { href: '/review', emoji: '🧠', label: 'Ulang' },
    { href: '/vocab', emoji: '📚', label: 'Kosakata' },
    { href: '/speaking', emoji: '🎙️', label: 'Ngobrol' },
    { href: '/settings', emoji: '⚙️', label: 'Setelan' },
  ];

  const fullNavItems: NavItem[] = [
    { href: '/home', emoji: '🏠', label: 'Today Hub' },
    { href: '/review', emoji: '🧠', label: 'Review' },
    {
      href: '/learn',
      emoji: isRussian ? '🇷🇺' : '🎓',
      label: isRussian ? 'Belajar Rusia' : 'Belajar',
    },
    ...(isEnglish
      ? [
          {
            href: '/toefl',
            emoji: '🎯',
            label: 'TOEFL Center',
            badge: profile.toefl_track,
          },
        ]
      : []),
    { href: '/speaking', emoji: '🎙️', label: 'Speaking Studio' },
    ...(isEnglish ? [{ href: '/reader', emoji: '📖', label: 'Micro-Reader' }] : []),
    ...(isRussian
      ? [{ href: '/russian-write', emoji: '✍️', label: 'Tulis & Huruf' }]
      : []),
    { href: '/coach', emoji: '💬', label: 'Coach AI' },
    { href: '/vocab', emoji: '📚', label: 'Kosakata' },
    { href: '/stats', emoji: '📊', label: 'Statistik' },
    { href: '/settings', emoji: '⚙️', label: 'Setelan' },
  ];

  const navItems = advancedMode ? fullNavItems : simpleNavItems;

  const handleRefresh = async () => {
    toast('Menyegarkan data...');
    await refreshStudyTime();
    router.refresh();
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      toast('Kamu telah berhasil keluar');
      router.replace('/login');
      router.refresh();
    } catch {
      toast('Gagal keluar. Coba lagi.');
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  const isWideRoute = pathname.startsWith('/toefl') || pathname.startsWith('/reader');

  return (
    <div className="min-h-dvh bg-duo-bg text-duo-text">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-50 flex h-[56px] w-full items-center justify-between gap-2 border-b border-duo-line bg-duo-bg/95 px-3 backdrop-blur-md lg:h-[60px] lg:px-7">
        <div className="flex shrink-0 items-center gap-2">
          {/* Mobile Strip-3 Hamburger Button (only needed in Advanced Mode; Simple Mode uses bottom tabs) */}
          {advancedMode && (
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Buka Menu Navigasi"
              title="Menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-duo-line bg-duo-card-sub text-duo-text transition active:scale-95 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <Link
            href={advancedMode ? '/home' : '/review'}
            className="flex items-center gap-1.5 text-base font-black tracking-tight text-duo-text lg:text-xl"
          >
            <span className="text-xl lg:text-2xl">🦉</span>
            <span>Duo-Review</span>
            {advancedMode && (
              <span className="hidden rounded-md border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-0.5 text-[10px] font-extrabold text-duo-blue sm:inline-block">
                V2
              </span>
            )}
          </Link>
        </div>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {advancedMode && (
            <>
              {/* Active Language / Track Pill */}
              <Link
                href="/settings"
                title={
                  ENABLE_MULTILANG
                    ? 'Ganti bahasa target di Setelan'
                    : 'Atur level CEFR & track TOEFL di Setelan'
                }
                className="hidden items-center gap-1 rounded-full border border-duo-line bg-duo-card-sub px-2.5 py-1 text-xs font-extrabold text-duo-muted transition hover:border-duo-blue hover:text-duo-text md:inline-flex"
              >
                <span>{isRussian ? '🇷🇺' : isEnglish ? '🇬🇧' : '🌍'}</span>
                <span>{profile.target_lang}</span>
                <span className="text-[10px] text-duo-blue">
                  ({profile.cefr_level}
                  {!ENABLE_MULTILANG ? ` · ${profile.toefl_track}` : ''})
                </span>
              </Link>

              {/* Synced Study Timer Chip */}
              <span
                className="shrink-0 rounded-full border border-duo-blue/35 bg-duo-blue/15 px-2.5 py-1 text-xs font-extrabold tabular-nums text-duo-blue"
                title={`Waktu belajar hari ini: ${formatStudyDuration(todaySeconds)} • Total: ${formatStudyDuration(totalSeconds)}`}
              >
                ⏱️ {formatStudyDuration(todaySeconds, true)}
              </span>
            </>
          )}

          {/* Streak Chip */}
          <span
            className="shrink-0 rounded-full border border-duo-yellow/30 bg-duo-yellow/12 px-2.5 py-1 text-xs font-extrabold text-duo-yellow"
            title="Streak harian berturut-turut"
          >
            🔥 {streak}
          </span>

          {advancedMode && (
            <>
              {/* Username */}
              <span className="hidden max-w-[120px] truncate text-xs font-bold text-duo-muted sm:inline">
                @{profile.username}
              </span>

              {/* Refresh */}
              <button
                type="button"
                onClick={handleRefresh}
                title="Segarkan Data"
                aria-label="Segarkan Data"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line text-duo-muted transition hover:border-duo-blue hover:text-duo-text active:scale-95"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          {/* Logout */}
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            title="Keluar"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-duo-line px-2 text-xs font-bold text-duo-muted transition hover:border-duo-red/60 hover:text-duo-red active:scale-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[85] bg-[#080e12]/75 backdrop-blur-xs lg:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Permanent Desktop Sidebar / Mobile Slide-Out Drawer */}
      <aside
        aria-label="Navigasi Utama"
        className={`fixed top-0 bottom-0 left-0 z-[90] flex w-[264px] max-w-[82vw] flex-col border-r-2 border-duo-line bg-duo-sidebar px-3 py-4 shadow-2xl transition-transform duration-200 ease-out lg:top-[60px] lg:z-40 lg:w-[238px] lg:max-w-none lg:translate-x-0 lg:shadow-none ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Mobile Drawer Header */}
        <div className="mb-3 flex items-center justify-between border-b border-duo-line pb-3 lg:hidden">
          <div className="flex items-center gap-2 font-black text-duo-text">
            <span className="text-xl">🦉</span>
            <div>
              <div className="text-sm leading-tight">Menu Belajar</div>
              <div className="text-[11px] font-bold text-duo-blue">
                {profile.target_lang} · {profile.cefr_level}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup Menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line text-duo-muted hover:text-duo-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className={`flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-sm font-extrabold transition ${
                  active
                    ? 'border-duo-blue/45 bg-duo-blue/15 text-duo-blue'
                    : 'border-transparent text-duo-muted hover:bg-white/[0.04] hover:text-duo-text'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="text-lg leading-none">{item.emoji}</span>
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span className="rounded-md border border-duo-yellow/40 bg-duo-yellow/15 px-1.5 py-0.5 text-[10px] font-black text-duo-yellow">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer Quick Status (only in Advanced Mode) */}
        {advancedMode && (
          <div className="mt-3 rounded-xl border border-duo-line bg-duo-card-sub p-3 text-xs">
            <div className="flex items-center justify-between font-bold text-duo-muted">
              <span>Target Harian</span>
              <span className="text-duo-green">
                {Math.min(
                  100,
                  Math.round(
                    (todaySeconds / Math.max(60, profile.daily_goal_minutes * 60)) *
                      100
                  )
                )}
                %
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-duo-line">
              <div
                className="h-full rounded-full bg-duo-green transition-all duration-500"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (todaySeconds /
                        Math.max(60, profile.daily_goal_minutes * 60)) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-duo-muted">
              {Math.floor(todaySeconds / 60)} / {profile.daily_goal_minutes} menit
              hari ini
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area (1 Screen 1 Focus, expanded cleanly for TOEFL Split-Screen) */}
      <main
        className={`min-h-[calc(100dvh-60px)] w-full px-3 pt-4 lg:pl-[268px] lg:pr-8 lg:pt-6 ${
          advancedMode ? 'pb-12' : 'pb-24 lg:pb-12'
        }`}
      >
        <div
          className={`mx-auto w-full ${
            isWideRoute ? 'max-w-[1140px]' : advancedMode ? 'max-w-[820px]' : 'max-w-[680px]'
          }`}
        >
          {children}
        </div>
      </main>

      {/* Clean Mobile Bottom Tab Bar (Simple Mode only — 1 tap switching on phone!) */}
      {!advancedMode && (
        <nav
          aria-label="Navigasi Bawah"
          className="fixed right-0 bottom-0 left-0 z-50 border-t border-duo-line bg-duo-sidebar/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
            {simpleNavItems.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                    active
                      ? 'bg-duo-blue/15 text-duo-blue'
                      : 'text-duo-muted hover:text-duo-text'
                  }`}
                >
                  <span className="text-lg leading-none">{item.emoji}</span>
                  <span className="mt-1">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <ConfirmModal
        open={logoutOpen}
        icon="👋"
        title="Keluar dari Akun?"
        description="Kamu bisa masuk lagi kapan saja dari HP atau laptop. Seluruh progres belajarmu tersimpan aman di Supabase."
        confirmLabel="Ya, Keluar"
        variant="red"
        loading={loggingOut}
        onConfirm={handleLogout}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
}
