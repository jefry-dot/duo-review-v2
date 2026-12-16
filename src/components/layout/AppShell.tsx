'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookOpen,
  Flame,
  Languages,
  Layers,
  LogOut,
  Menu,
  Mic,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { ENABLE_MULTILANG } from '@/lib/feature-flags';
import { formatStudyDuration } from '@/types/database';

interface NavItem {
  href: string;
  emoji?: string;
  icon?: 'review' | 'vocab' | 'translate' | 'speaking' | 'settings';
  label: string;
  badge?: string;
}

function renderNavIcon(item: NavItem, active: boolean) {
  const cls = `h-[18px] w-[18px] shrink-0 ${active ? 'text-duo-blue' : 'text-duo-muted'}`;
  if (item.icon === 'review') return <Layers className={cls} />;
  if (item.icon === 'vocab') return <BookOpen className={cls} />;
  if (item.icon === 'translate') return <Languages className={cls} />;
  if (item.icon === 'speaking') return <Mic className={cls} />;
  if (item.icon === 'settings') return <Settings className={cls} />;
  return <span className="text-base leading-none">{item.emoji}</span>;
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
    { href: '/review', icon: 'review', label: 'Ulang' },
    { href: '/vocab', icon: 'vocab', label: 'Kosakata' },
    { href: '/translate', icon: 'translate', label: 'Terjemah' },
    { href: '/speaking', icon: 'speaking', label: 'Ngobrol' },
    { href: '/settings', icon: 'settings', label: 'Setelan' },
  ];

  const fullNavItems: NavItem[] = [
    { href: '/home', emoji: '🏠', label: 'Today Hub' },
    { href: '/review', emoji: '🧠', label: 'Review' },
    { href: '/translate', icon: 'translate', label: 'Terjemah' },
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
  const isTranslateRoute = pathname.startsWith('/translate');

  return (
    <div className="min-h-dvh bg-duo-bg text-duo-text">
      {/* Top Sticky Header — FreeLingo flat 0px architectural bar */}
      <header className="sticky top-0 z-50 flex h-[56px] w-full items-center justify-between gap-2 border-b border-duo-line bg-duo-sidebar px-3 lg:h-[60px] lg:px-7">
        <div className="flex shrink-0 items-center gap-2">
          {/* Mobile Strip-3 Hamburger Button (only needed in Advanced Mode; Simple Mode uses bottom tabs) */}
          {advancedMode && (
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Buka Menu Navigasi"
              title="Menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] border border-duo-line bg-duo-card text-duo-text transition active:scale-[0.98] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <Link
            href={advancedMode ? '/home' : '/review'}
            className="group flex items-center gap-2.5 text-base font-bold tracking-tight text-duo-text lg:text-[17px]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Duo-Review"
              width={30}
              height={30}
              className="h-[30px] w-[30px] shrink-0 border border-duo-line-2 object-cover transition group-hover:border-duo-blue"
            />
            <span className="tracking-tight">
              Duo<span className="text-duo-blue">Review</span>
            </span>
            {advancedMode && (
              <span className="hidden border border-duo-line bg-duo-card px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-duo-muted uppercase sm:inline-block">
                Lengkap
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
                className="hidden items-center gap-1 border border-duo-line bg-duo-card px-2.5 py-1 text-xs font-semibold text-duo-muted transition hover:border-duo-blue hover:text-duo-text md:inline-flex"
              >
                <span>{profile.target_lang}</span>
                <span className="text-[10px] text-duo-blue">
                  ({profile.cefr_level}
                  {!ENABLE_MULTILANG ? ` · ${profile.toefl_track}` : ''})
                </span>
              </Link>

              {/* Synced Study Timer Chip */}
              <span
                className="shrink-0 border border-duo-blue/35 bg-duo-card px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-duo-blue"
                title={`Waktu belajar hari ini: ${formatStudyDuration(todaySeconds)} • Total: ${formatStudyDuration(totalSeconds)}`}
              >
                {formatStudyDuration(todaySeconds, true)}
              </span>
            </>
          )}

          {/* Streak Chip */}
          <span
            className="inline-flex shrink-0 items-center gap-1 border border-duo-line bg-duo-card px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-duo-text"
            title="Streak harian berturut-turut"
          >
            <Flame className="h-3.5 w-3.5 text-duo-yellow" />
            <span>{streak}</span>
          </span>

          {advancedMode && (
            <>
              {/* Username */}
              <span className="hidden max-w-[120px] truncate text-xs font-medium text-duo-muted sm:inline">
                @{profile.username}
              </span>

              {/* Refresh */}
              <button
                type="button"
                onClick={handleRefresh}
                title="Segarkan Data"
                aria-label="Segarkan Data"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-duo-line text-duo-muted transition hover:border-duo-blue hover:text-duo-text active:scale-[0.98]"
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
            className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-duo-line px-2.5 text-xs font-semibold text-duo-muted transition hover:border-duo-red/60 hover:text-duo-red active:scale-[0.98]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[85] bg-black/80 lg:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Permanent Desktop Sidebar / Mobile Slide-Out Drawer */}
      <aside
        aria-label="Navigasi Utama"
        className={`fixed top-0 bottom-0 left-0 z-[90] flex w-[256px] max-w-[82vw] flex-col border-r border-duo-line bg-duo-sidebar px-3 py-4 transition-transform duration-200 ease-out lg:top-[60px] lg:z-40 lg:w-[228px] lg:max-w-none lg:translate-x-0 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Mobile Drawer Header */}
        <div className="mb-3 flex items-center justify-between border-b border-duo-line pb-3 lg:hidden">
          <div className="flex items-center gap-2.5 font-bold text-duo-text">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Duo-Review"
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 border border-duo-line-2 object-cover"
            />
            <div>
              <div className="text-sm leading-tight">
                Duo<span className="text-duo-blue">Review</span>
              </div>
              <div className="text-[11px] font-medium text-duo-muted">
                {profile.target_lang} · {profile.cefr_level}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup Menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-duo-line text-duo-muted hover:text-duo-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                onClick={() => setDrawerOpen(false)}
                className={`flex items-center justify-between border-l-2 px-3 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'border-duo-blue bg-gradient-to-r from-duo-blue/14 via-duo-card to-duo-card text-duo-text'
                    : 'border-transparent text-duo-muted hover:bg-duo-card/55 hover:text-duo-text'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {renderNavIcon(item, active)}
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span className="border border-duo-line bg-duo-card-sub px-1.5 py-0.5 text-[10px] font-semibold text-duo-yellow">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer Quick Status */}
        {advancedMode ? (
          <div className="mt-3 border border-duo-line bg-duo-card p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-duo-muted">
              <span>Target Harian</span>
              <span className="font-mono text-duo-blue">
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
            <div className="mt-1.5 h-1.5 overflow-hidden bg-duo-line">
              <div
                className="h-full bg-duo-blue transition-all duration-500"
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
        ) : (
          <div className="mt-3 hidden border border-duo-line bg-duo-card-sub px-3 py-2.5 text-[11px] lg:block">
            <div className="flex items-center justify-between">
              <span className="font-semibold tracking-wider text-duo-muted uppercase">
                Fokus Aktif
              </span>
              <span className="border border-duo-blue/35 bg-duo-blue/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-duo-blue">
                {profile.cefr_level}
              </span>
            </div>
            <div className="mt-1 font-medium text-duo-text">
              {profile.target_lang} · @{profile.username}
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
            isWideRoute
              ? 'max-w-[1140px]'
              : isTranslateRoute
                ? 'max-w-[980px]'
                : advancedMode
                  ? 'max-w-[820px]'
                  : 'max-w-[680px]'
          }`}
        >
          {children}
        </div>
      </main>

      {/* Clean Mobile Bottom Tab Bar (FreeLingo flat 0px architectural bar) */}
      {!advancedMode && (
        <nav
          aria-label="Navigasi Bawah"
          className="fixed right-0 bottom-0 left-0 z-50 border-t border-duo-line bg-duo-sidebar px-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5">
            {simpleNavItems.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center border-t-2 py-2 text-[11px] font-semibold transition ${
                    active
                      ? 'border-duo-blue bg-duo-card text-duo-text'
                      : 'border-transparent text-duo-muted hover:text-duo-text'
                  }`}
                >
                  {renderNavIcon(item, active)}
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
