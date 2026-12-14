'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Download,
  Flame,
  Mic,
  Shield,
  Sparkles,
  Target,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import {
  CEFR_LEVELS,
  formatStudyDuration,
  todayDateString,
  TOEFL_TRACKS,
  type CefrLevel,
  type ErrorPatternRow,
  type LearningTrack,
  type ReadinessResult,
  type ToeflTrack,
  type UserProfile,
} from '@/types/database';

interface StarterDeckMeta {
  id: 'oxford_core' | 'toefl_awl' | 'phrasal_verbs';
  title: string;
  badge: string;
  recommendedFor: LearningTrack[];
  description: string;
  count: number;
  installed: boolean;
}

interface HomePayload {
  today: string;
  profile: UserProfile;
  summary: {
    totalWords: number;
    dueToday: number;
    overdueCount: number;
    mature: number;
    reviewsToday: number;
    accuracy7d: number | null;
    streak: number;
    todaySeconds: number;
    dailyGoalMinutes: number;
  };
  mission: {
    missionDate: string;
    reviewDone: boolean;
    drillDone: boolean;
    outputDone: boolean;
    completedCount: number;
    momentumSecured: boolean;
    restDayUsed: boolean;
    restTokens: number;
    perfectDaysStreak: number;
    reviewsToday: number;
    reviewTarget: number;
  };
  readiness: ReadinessResult;
  errorPatterns: ErrorPatternRow[];
  nextModule: {
    id: string;
    num: string;
    category: string;
    title: string;
    completedCount: number;
    totalModules: number;
  };
  needsOnboarding: boolean;
  starterDecks: StarterDeckMeta[];
}

const TRACK_OPTIONS: Array<{
  id: LearningTrack;
  emoji: string;
  title: string;
  desc: string;
}> = [
  {
    id: 'general',
    emoji: '💼',
    title: 'Practical & Workplace',
    desc: 'Fokus grammar kerja, email, meeting, phrasal verbs & speaking natural.',
  },
  {
    id: 'toefl',
    emoji: '🎯',
    title: 'TOEFL Mastery',
    desc: 'Fokus skor ITP/iBT: Structure, Error [A-D], Reading, Listening, Writing.',
  },
  {
    id: 'both',
    emoji: '🚀',
    title: 'Keduanya (All-in-One)',
    desc: 'Gabungkan kelancaran praktis sehari-hari dengan target skor TOEFL.',
  },
];

export default function TodayHubPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { profile, todaySeconds, updateProfileState, setStreak } =
    useAppContext();

  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [seedingDeckId, setSeedingDeckId] = useState<string | null>(null);
  const [usingRestDay, setUsingRestDay] = useState(false);

  // Quick Onboarding state
  const [showOnboarding, setShowOnboarding] = useState(false);
  const dismissedOnboardingRef = useRef(false);
  const [obTrack, setObTrack] = useState<LearningTrack>(
    profile.learning_track || 'both'
  );
  const [obToeflTrack, setObToeflTrack] = useState<ToeflTrack>(
    profile.toefl_track
  );
  const [obCefr, setObCefr] = useState<CefrLevel>(profile.cefr_level);
  const [obTargetScore, setObTargetScore] = useState<string>(
    profile.target_score ? String(profile.target_score) : ''
  );
  const [obTargetDate, setObTargetDate] = useState<string>(
    profile.target_date || ''
  );
  const [obSelectedDecks, setObSelectedDecks] = useState<string[]>([
    'oxford_core',
    'toefl_awl',
  ]);
  const [savingOnboarding, setSavingOnboarding] = useState(false);

  const loadHome = useCallback(async () => {
    try {
      const today = todayDateString();
      const tz = new Date().getTimezoneOffset();
      const res = await fetch(
        `/api/home?date=${encodeURIComponent(today)}&tz=${tz}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const payload = (await res.json()) as HomePayload;
      setData(payload);
      setStreak(payload.summary.streak);
      if (payload.needsOnboarding && !profile.learning_track && !dismissedOnboardingRef.current) {
        setShowOnboarding(true);
      }
    } catch {
      toast('Gagal memuat Today Hub. Coba segarkan halaman.');
    } finally {
      setLoading(false);
    }
  }, [profile.learning_track, setStreak, toast]);

  useEffect(() => {
    let active = true;
    const today = todayDateString();
    const tz = new Date().getTimezoneOffset();
    fetch(`/api/home?date=${encodeURIComponent(today)}&tz=${tz}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: HomePayload | null) => {
        if (!active || !payload) return;
        setData(payload);
        setStreak(payload.summary.streak);
        if (
          payload.needsOnboarding &&
          !profile.learning_track &&
          !dismissedOnboardingRef.current
        ) {
          setShowOnboarding(true);
        }
      })
      .catch(() => {
        if (active) toast('Gagal memuat Today Hub. Coba segarkan halaman.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile.learning_track, setStreak, toast]);

  const handleTrackPick = (t: LearningTrack) => {
    setObTrack(t);
    if (t === 'general') {
      setObSelectedDecks(['oxford_core', 'phrasal_verbs']);
    } else if (t === 'toefl') {
      setObSelectedDecks(['toefl_awl', 'phrasal_verbs']);
    } else {
      setObSelectedDecks(['oxford_core', 'toefl_awl']);
    }
  };

  const toggleObDeck = (id: string) => {
    setObSelectedDecks((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOnboarding(true);
    try {
      const res = await fetch('/api/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete-onboarding',
          date: todayDateString(),
          learning_track: obTrack,
          toefl_track: obToeflTrack,
          cefr_level: obCefr,
          target_score: obTargetScore ? Number(obTargetScore) : null,
          target_date: obTargetDate || null,
          deckIds: obSelectedDecks,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || 'Gagal menyimpan setup awal.');
        return;
      }
      if (json.profile) updateProfileState(json.profile);
      toast(
        json.seededCount > 0
          ? `Setup selesai! ${json.seededCount} kartu Starter Deck masuk ke SM-2 🎉`
          : 'Setup target belajar berhasil disimpan! 🎉'
      );
      setShowOnboarding(false);
      await loadHome();
      router.refresh();
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setSavingOnboarding(false);
    }
  };

  const handleSeedSingleDeck = async (deckId: string, title: string) => {
    setSeedingDeckId(deckId);
    try {
      const res = await fetch('/api/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'seed-starter-deck',
          date: todayDateString(),
          deckId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || 'Gagal memasang Starter Deck.');
        return;
      }
      toast(
        json.seededCount > 0
          ? `✅ ${json.seededCount} kartu "${title}" ditambahkan ke SM-2!`
          : `Semua kartu di "${title}" sudah ada di kosakatamu.`
      );
      await loadHome();
    } catch {
      toast('Gagal memasang Starter Deck.');
    } finally {
      setSeedingDeckId(null);
    }
  };

  const handleUseRestDay = async () => {
    setUsingRestDay(true);
    try {
      const res = await fetch('/api/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'use-rest-day',
          date: todayDateString(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || 'Tidak bisa mengaktifkan Rest Day.');
        return;
      }
      toast('🛡️ Rest Day aktif! Streak hari ini aman — istirahat dulu dan lanjut besok.');
      await loadHome();
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setUsingRestDay(false);
    }
  };

  if (loading) {
    return (
      <div className="duo-card p-10 text-center">
        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
        <p className="text-sm font-bold text-duo-muted">
          Menyiapkan Today Hub belajarmu...
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="duo-card p-6 text-center text-sm text-duo-red">
        Gagal memuat beranda. Klik tombol segarkan di kanan atas.
      </div>
    );
  }

  const { summary, mission, readiness, errorPatterns, nextModule, starterDecks } =
    data;
  const liveTodaySec = Math.max(todaySeconds, summary.todaySeconds);
  const uninstalledDecks = starterDecks.filter((d) => !d.installed);

  // Adaptive Primary CTA (1 clear next step — zero decision fatigue)
  const primaryCta = (() => {
    if (summary.totalWords === 0) {
      return {
        badge: 'MULAI CEPAT',
        title: 'Aktifkan Starter Deck Bahasa Inggris pertamamu',
        desc: 'Pasang 15–30 kartu siap pakai dengan IPA & contoh kalimat dalam 1 klik (tanpa kuota AI).',
        buttonLabel: '⚡ Setup Cepat 30 Detik',
        href: null as string | null,
        onClick: () => setShowOnboarding(true),
      };
    }
    if (summary.dueToday > 0) {
      return {
        badge: 'PRIORITAS #1 HARI INI',
        title: `${summary.dueToday} kartu menunggu review SM-2`,
        desc:
          summary.overdueCount > 0
            ? `${summary.overdueCount} di antaranya sudah lewat jadwal. Selesaikan minimal 10 kartu untuk mengamankan streak!`
            : 'Jaga ingatan tetap tajam — cukup 4–5 menit untuk selesaikan antrean hari ini.',
        buttonLabel: `🧠 Mulai Sesi Review (${summary.dueToday})`,
        href: '/review',
        onClick: undefined,
      };
    }
    if (!mission.drillDone) {
      return {
        badge: 'LANGKAH #2 · DRILL TERFOKUS',
        title: `Lanjutkan ${nextModule.num}: ${nextModule.title}`,
        desc: `Progres kurikulum: ${nextModule.completedCount}/${nextModule.totalModules} modul selesai. Atau langsung uji kemampuan di TOEFL Center.`,
        buttonLabel: '🎓 Lanjut Belajar Terarah',
        href: '/learn',
        onClick: undefined,
      };
    }
    if (!mission.outputDone) {
      return {
        badge: 'LANGKAH #3 · OUTPUT AKTIF',
        title: 'Latih Speaking 60 Detik atau Writing 1 Paragraf',
        desc: 'Tutup 3/3 misi harianmu dengan latihan produksi bahasa aktif dan kumpulkan progres token Rest Day.',
        buttonLabel: '🎙️ Buka Speaking Studio',
        href: '/speaking',
        onClick: undefined,
      };
    }
    return {
      badge: 'MISI HARIAN 3/3 SELESAI 🎉',
      title: 'Semua target harian sudah tuntas!',
      desc: 'Mau tambah jam terbang? Lakukan latihan bebas SM-2 atau ngobrol santai dengan Coach AI.',
      buttonLabel: '🎯 Latihan TOEFL Center',
      href: '/toefl',
      onClick: undefined,
    };
  })();

  const readinessColor =
    readiness.overall >= 75
      ? 'text-duo-green'
      : readiness.overall >= 45
        ? 'text-duo-blue'
        : 'text-duo-yellow';

  return (
    <div className="space-y-4 animate-fade-in">
      {/* 30-SECOND QUICK ONBOARDING CARD */}
      {showOnboarding && (
        <form
          onSubmit={handleCompleteOnboarding}
          className="duo-card border-duo-blue/60 bg-duo-card p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-duo-blue/40 bg-duo-blue/15 px-2.5 py-0.5 text-[11px] font-black text-duo-blue uppercase">
                <Sparkles className="h-3 w-3" /> Setup Cepat 30 Detik
              </span>
              <h2 className="mt-1.5 text-xl font-black text-duo-text">
                Atur Fokus Bahasa Inggrismu
              </h2>
              <p className="text-xs text-duo-muted">
                Pilih jalur belajar dan aktifkan Starter Deck supaya langsung bisa mulai tanpa halaman kosong.
              </p>
            </div>
            {profile.learning_track && (
              <button
                type="button"
                onClick={() => setShowOnboarding(false)}
                className="text-xs font-bold text-duo-muted hover:text-duo-text"
              >
                Tutup
              </button>
            )}
          </div>

          {/* Track Picker */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {TRACK_OPTIONS.map((opt) => {
              const selected = obTrack === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleTrackPick(opt.id)}
                  className={`rounded-xl border-2 p-3.5 text-left transition ${
                    selected
                      ? 'border-duo-blue bg-duo-blue/15'
                      : 'border-duo-line bg-duo-bg hover:border-duo-blue/45'
                  }`}
                >
                  <div className="text-xl">{opt.emoji}</div>
                  <div className="mt-1 text-sm font-black text-duo-text">
                    {opt.title}
                  </div>
                  <div className="mt-0.5 text-xs leading-snug text-duo-muted">
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Level & Target Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-extrabold text-duo-muted uppercase">
                Level CEFR
              </label>
              <select
                value={obCefr}
                onChange={(e) => setObCefr(e.target.value as CefrLevel)}
                className="duo-input text-sm"
              >
                {CEFR_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-extrabold text-duo-muted uppercase">
                Track TOEFL
              </label>
              <select
                value={obToeflTrack}
                onChange={(e) => setObToeflTrack(e.target.value as ToeflTrack)}
                className="duo-input text-sm"
              >
                {TOEFL_TRACKS.map((t) => (
                  <option key={t} value={t}>
                    TOEFL {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-extrabold text-duo-muted uppercase">
                Target Skor (Opsional)
              </label>
              <input
                type="number"
                min={10}
                max={677}
                placeholder={obToeflTrack === 'IBT' ? 'mis. 95' : 'mis. 550'}
                value={obTargetScore}
                onChange={(e) => setObTargetScore(e.target.value)}
                className="duo-input text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-extrabold text-duo-muted uppercase">
                Target Tanggal
              </label>
              <input
                type="date"
                value={obTargetDate}
                onChange={(e) => setObTargetDate(e.target.value)}
                className="duo-input text-sm"
              />
            </div>
          </div>

          {/* Starter Decks Selection */}
          <div>
            <div className="mb-2 text-xs font-extrabold text-duo-muted uppercase">
              Pilih Starter Deck (Gratis · 0 Kuota AI)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {starterDecks.map((deck) => {
                const checked = obSelectedDecks.includes(deck.id);
                return (
                  <button
                    key={deck.id}
                    type="button"
                    onClick={() => toggleObDeck(deck.id)}
                    className={`rounded-xl border-2 p-3 text-left transition ${
                      checked
                        ? 'border-duo-green bg-duo-green/12'
                        : 'border-duo-line bg-duo-bg'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-duo-text">
                        {deck.title}
                      </span>
                      <span className="text-[10px] font-extrabold text-duo-blue">
                        {deck.count} kata
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-duo-muted">
                      {deck.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                dismissedOnboardingRef.current = true;
                setShowOnboarding(false);
              }}
              className="duo-btn duo-btn-ghost text-xs"
            >
              Nanti Saja
            </button>
            <button
              type="submit"
              disabled={savingOnboarding}
              className="duo-btn duo-btn-primary text-xs sm:min-w-[210px]"
            >
              {savingOnboarding ? 'Menyimpan...' : 'Simpan & Mulai Belajar 🚀'}
            </button>
          </div>
        </form>
      )}

      {/* HERO ADAPTIVE PRIMARY CTA */}
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-duo-green/45 bg-duo-green/15 px-2.5 py-0.5 text-[11px] font-black text-duo-green uppercase">
                {primaryCta.badge}
              </span>
              <span className="rounded-full border border-duo-line bg-duo-bg px-2.5 py-0.5 text-[11px] font-bold text-duo-muted">
                🇬🇧 English · {profile.cefr_level} · TOEFL {profile.toefl_track}
              </span>
            </div>
            <h1 className="mt-2.5 text-xl font-black text-duo-text sm:text-2xl">
              {primaryCta.title}
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-duo-muted">
              {primaryCta.desc}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            {primaryCta.href ? (
              <Link
                href={primaryCta.href}
                className="duo-btn duo-btn-primary w-full sm:w-auto sm:min-w-[230px]"
              >
                {primaryCta.buttonLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={primaryCta.onClick}
                className="duo-btn duo-btn-primary w-full sm:w-auto sm:min-w-[230px]"
              >
                {primaryCta.buttonLabel}
              </button>
            )}

            <div className="flex items-center gap-3 text-xs font-bold text-duo-muted">
              <span>🔥 Streak {summary.streak} hari</span>
              <span>·</span>
              <span>
                ⏱️ {formatStudyDuration(liveTodaySec, true)} /{' '}
                {summary.dailyGoalMinutes}m
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2-COLUMN GRID: 3-SLOT DAILY MISSION + READINESS GAUGE */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 3-SLOT DAILY MISSION */}
        <div className="duo-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-duo-text">
                  ✅ 3-Slot Misi Harian (±8 Menit)
                </h2>
                <p className="text-xs text-duo-muted">
                  Selesaikan <b>1 slot</b> = streak aman · <b>3/3 slot</b> = progres Token Rest Day
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-black ${
                  mission.completedCount === 3
                    ? 'bg-duo-green/20 text-duo-green'
                    : mission.momentumSecured
                      ? 'bg-duo-blue/20 text-duo-blue'
                      : 'bg-duo-bg text-duo-muted'
                }`}
              >
                {mission.completedCount} / 3
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {/* Slot 1 */}
              <Link
                href="/review"
                className={`flex items-center justify-between gap-3 rounded-xl border-2 p-3 transition ${
                  mission.reviewDone
                    ? 'border-duo-green/50 bg-duo-green/10'
                    : 'border-duo-line bg-duo-bg hover:border-duo-blue/50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {mission.reviewDone ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-duo-green" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-duo-muted" />
                  )}
                  <div>
                    <div className="text-sm font-extrabold text-duo-text">
                      1. Review SM-2 ({Math.min(mission.reviewsToday, mission.reviewTarget)}/{mission.reviewTarget})
                    </div>
                    <div className="text-[11px] text-duo-muted">
                      {summary.dueToday > 0
                        ? `${summary.dueToday} kartu jatuh tempo hari ini`
                        : 'Antrean hari ini sudah bersih'}
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-duo-muted" />
              </Link>

              {/* Slot 2 */}
              <Link
                href={profile.learning_track === 'toefl' ? '/toefl' : '/learn'}
                className={`flex items-center justify-between gap-3 rounded-xl border-2 p-3 transition ${
                  mission.drillDone
                    ? 'border-duo-green/50 bg-duo-green/10'
                    : 'border-duo-line bg-duo-bg hover:border-duo-blue/50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {mission.drillDone ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-duo-green" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-duo-muted" />
                  )}
                  <div>
                    <div className="text-sm font-extrabold text-duo-text">
                      2. 1 Drill Terfokus
                    </div>
                    <div className="text-[11px] text-duo-muted">
                      Selesaikan 1 sesi TOEFL Drill atau Guided Lesson
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-duo-muted" />
              </Link>

              {/* Slot 3 */}
              <Link
                href="/speaking"
                className={`flex items-center justify-between gap-3 rounded-xl border-2 p-3 transition ${
                  mission.outputDone
                    ? 'border-duo-green/50 bg-duo-green/10'
                    : 'border-duo-line bg-duo-bg hover:border-duo-blue/50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {mission.outputDone ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-duo-green" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-duo-muted" />
                  )}
                  <div>
                    <div className="text-sm font-extrabold text-duo-text">
                      3. 1 Output Aktif
                    </div>
                    <div className="text-[11px] text-duo-muted">
                      Speaking 45s / Shadowing / TOEFL Writing Lab
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-duo-muted" />
              </Link>
            </div>
          </div>

          {/* Earned Rest Day Footer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-duo-line bg-duo-card-sub px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-duo-blue" />
              <div>
                <span className="font-extrabold text-duo-text">
                  Rest Day Token: {mission.restTokens}/2
                </span>
                <span className="ml-2 text-[11px] text-duo-muted">
                  ({mission.perfectDaysStreak}/3 hari 3/3)
                </span>
              </div>
            </div>
            {mission.restDayUsed ? (
              <span className="rounded-md bg-duo-blue/15 px-2 py-0.5 text-[11px] font-extrabold text-duo-blue">
                🛡️ Rest Day Aktif
              </span>
            ) : mission.completedCount === 0 && mission.restTokens > 0 ? (
              <button
                type="button"
                disabled={usingRestDay}
                onClick={handleUseRestDay}
                className="rounded-lg border border-duo-blue/50 bg-duo-blue/12 px-2.5 py-1 text-[11px] font-extrabold text-duo-blue hover:bg-duo-blue/20"
              >
                {usingRestDay ? 'Mengaktifkan...' : 'Pakai Rest Day'}
              </button>
            ) : (
              <span className="flex items-center gap-1 text-[11px] font-bold text-duo-green">
                <Flame className="h-3.5 w-3.5" />
                {mission.momentumSecured ? 'Streak Aman' : 'Butuh 1 slot'}
              </span>
            )}
          </div>
        </div>

        {/* EXAM & ENGLISH READINESS GAUGE */}
        <div className="duo-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-duo-text">
                  🎯 Readiness Index
                </h2>
                <p className="text-xs text-duo-muted">
                  Dihitung real-time dari data belajarmu (0 kuota AI)
                </p>
              </div>
              <div className="text-right">
                <div className={`text-3xl font-black tabular-nums ${readinessColor}`}>
                  {readiness.overall}%
                </div>
                <div className="text-[11px] font-extrabold text-duo-muted">
                  {readiness.statusLabel}
                </div>
              </div>
            </div>

            {/* Target Score & Countdown Pills */}
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {profile.target_score ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-duo-yellow/40 bg-duo-yellow/10 px-2.5 py-1 font-extrabold text-duo-yellow">
                  <Target className="h-3.5 w-3.5" />
                  Target: {profile.target_score}
                </span>
              ) : null}
              {readiness.daysRemaining !== null ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-duo-blue/40 bg-duo-blue/10 px-2.5 py-1 font-extrabold text-duo-blue">
                  <Calendar className="h-3.5 w-3.5" />
                  {readiness.daysRemaining > 0
                    ? `H-${readiness.daysRemaining} menuju target`
                    : readiness.daysRemaining === 0
                      ? 'Hari H Target!'
                      : 'Target tanggal terlewati'}
                </span>
              ) : (
                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1 rounded-lg border border-duo-line bg-duo-bg px-2.5 py-1 font-bold text-duo-muted hover:border-duo-blue hover:text-duo-text"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Atur Target &amp; Tanggal Ujian
                </Link>
              )}
            </div>

            {/* 4 Sub-bars */}
            <div className="mt-4 space-y-2.5">
              {[
                { label: 'Memori SM-2', val: readiness.components.memory, color: 'bg-duo-green' },
                { label: 'Kurikulum Modul', val: readiness.components.curriculum, color: 'bg-duo-blue' },
                { label: 'Akurasi 7H & Tes', val: readiness.components.accuracy, color: 'bg-duo-yellow' },
                { label: 'Konsistensi Mingguan', val: readiness.components.consistency, color: 'bg-duo-green' },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-duo-muted">{row.label}</span>
                    <span className="text-duo-text tabular-nums">{row.val}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-duo-line">
                    <div
                      className={`h-full rounded-full ${row.color} transition-all duration-500`}
                      style={{ width: `${Math.max(3, row.val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-duo-line pt-3 text-xs">
            <span className="text-duo-muted">
              {summary.totalWords} kata · {summary.mature} hafal kuat
            </span>
            <Link
              href="/stats"
              className="font-extrabold text-duo-blue hover:underline"
            >
              Lihat Statistik Lengkap →
            </Link>
          </div>
        </div>
      </div>

      {/* TOP L1 ERROR PATTERNS + QUICK JUMP */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="duo-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-base font-black text-duo-text">
              <AlertTriangle className="h-4 w-4 text-duo-yellow" />
              Pola Kesalahan Terbanyakmu
            </h2>
            <Link
              href="/toefl"
              className="text-xs font-extrabold text-duo-blue hover:underline"
            >
              Latih →
            </Link>
          </div>
          {errorPatterns.length === 0 ? (
            <p className="mt-3 text-xs leading-relaxed text-duo-muted">
              Belum ada pola kesalahan tercatat. Saat kamu mengerjakan TOEFL Drill, Writing Lab, atau Speaking Studio, pola jebakan berulang akan otomatis muncul di sini.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {errorPatterns.map((ep) => (
                <div
                  key={ep.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-duo-line bg-duo-bg px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-duo-text">
                      {ep.grammar_tag}
                    </div>
                    {ep.last_example && (
                      <div className="truncate text-[11px] text-duo-muted">
                        {ep.last_example}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 rounded-md bg-duo-red/15 px-2 py-0.5 text-[11px] font-black text-duo-red">
                    {ep.mistake_count}x
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* QUICK LAUNCH & STARTER DECKS */}
        <div className="duo-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-base font-black text-duo-text">
              <BookOpen className="h-4 w-4 text-duo-blue" />
              Akses Cepat &amp; Starter Deck
            </h2>
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              className="text-xs font-extrabold text-duo-blue hover:underline"
            >
              Ubah Track
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link
              href="/toefl"
              className="rounded-xl border border-duo-line bg-duo-bg p-3 text-xs font-extrabold text-duo-text transition hover:border-duo-blue"
            >
              🎯 TOEFL Center
              <div className="mt-0.5 font-normal text-duo-muted">
                Structure · Reading · Writing
              </div>
            </Link>
            <Link
              href="/speaking"
              className="rounded-xl border border-duo-line bg-duo-bg p-3 text-xs font-extrabold text-duo-text transition hover:border-duo-blue"
            >
              <span className="inline-flex items-center gap-1">
                <Mic className="h-3.5 w-3.5 text-duo-green" /> Speaking Studio
              </span>
              <div className="mt-0.5 font-normal text-duo-muted">
                Shadowing · 15s→45s · Live
              </div>
            </Link>
            <Link
              href="/reader"
              className="rounded-xl border border-duo-line bg-duo-bg p-3 text-xs font-extrabold text-duo-text transition hover:border-duo-blue"
            >
              📖 Micro-Reader
              <div className="mt-0.5 font-normal text-duo-muted">
                Baca &amp; 1-Klik Mining SM-2
              </div>
            </Link>
            <Link
              href="/coach"
              className="rounded-xl border border-duo-line bg-duo-bg p-3 text-xs font-extrabold text-duo-text transition hover:border-duo-blue"
            >
              💬 Coach AI
              <div className="mt-0.5 font-normal text-duo-muted">
                Chat &amp; Debrief Live Voice
              </div>
            </Link>
          </div>

          {uninstalledDecks.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-duo-line pt-3">
              <div className="text-[11px] font-extrabold text-duo-muted uppercase">
                Pasang Starter Deck Siap Pakai (0 AI Call)
              </div>
              {uninstalledDecks.map((deck) => (
                <div
                  key={deck.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-duo-line bg-duo-card-sub px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-duo-text">
                      {deck.title}{' '}
                      <span className="text-[10px] text-duo-blue">
                        ({deck.count} kata)
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-duo-muted">
                      {deck.badge}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={seedingDeckId === deck.id}
                    onClick={() => handleSeedSingleDeck(deck.id, deck.title)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-duo-green/50 bg-duo-green/12 px-2.5 py-1 text-[11px] font-extrabold text-duo-green hover:bg-duo-green/20"
                  >
                    <Download className="h-3 w-3" />
                    {seedingDeckId === deck.id ? '...' : 'Pasang'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
