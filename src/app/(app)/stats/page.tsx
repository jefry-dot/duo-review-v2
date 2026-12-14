'use client';

import React, { useEffect, useState } from 'react';
import { useAppContext } from '@/components/providers/AppContext';
import {
  formatStudyDuration,
  todayDateString,
  type ErrorPatternRow,
  type ReadinessResult,
} from '@/types/database';

interface StatsPayload {
  targetLang: string;
  cefrLevel: string;
  toeflTrack: string;
  learningTrack?: string | null;
  targetScore?: number | null;
  targetDate?: string | null;
  readiness?: ReadinessResult;
  errorPatterns?: ErrorPatternRow[];
  totalWords: number;
  dueToday: number;
  newWords: number;
  learning: number;
  mature: number;
  reviewsToday: number;
  accuracy7d: number | null;
  streak: number;
  todaySeconds: number;
  totalSeconds: number;
  forecast: Array<{ date: string; count: number }>;
  hardest: Array<{ word: string; meaning: string; ipa: string; lapses: number }>;
  toeflSummary: {
    totalAttempts: number;
    latestEstimatedScore: number | null;
    latestEstimatedDisplay?: string | null;
    latestEstimatedContext?: string | null;
    sectionBreakdown: Array<{
      section: string;
      avgPercent: number;
      attempts: number;
      latestEstimatedScore: number | null;
    }>;
    recentAttempts: Array<{
      id: string;
      section: string;
      topic_tag: string;
      correct_count: number;
      total_questions: number;
      score_percent: number | null;
      estimated_score: number | null;
      created_at: string;
    }>;
  };
}

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const SECTION_LABELS: Record<string, string> = {
  structure: '📐 Structure',
  error: '🔍 Error Recognition',
  vocab: '📖 Academic Vocab',
  reading: '📄 Long Reading',
  listening: '🎧 Audio Listening',
  writing: '✍️ TOEFL Writing',
  speaking: '🎙️ Speaking Eval',
  shadowing: '🗣️ Shadowing Lab',
  mock_itp: '⚡ Mini Mock ITP',
  mock_ibt: '⚡ Mini Mock iBT',
  placement: '🎯 Placement Test',
};

export default function StatsPage() {
  const { profile, todaySeconds, totalSeconds, setStreak } = useAppContext();
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const today = todayDateString();
    fetch(`/api/stats?date=${encodeURIComponent(today)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: StatsPayload | null) => {
        if (active && d) {
          setStats(d);
          setStreak(d.streak);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile.target_lang, setStreak]);

  if (loading) {
    return (
      <div className="duo-card p-10 text-center">
        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
        <p className="text-sm text-duo-muted">Memuat statistik belajarmu...</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="duo-card p-6 text-center text-sm text-duo-red">
        Gagal memuat statistik. Coba segarkan halaman.
      </div>
    );
  }

  const maxForecast = Math.max(1, ...stats.forecast.map((f) => f.count));
  const liveToday = Math.max(todaySeconds, stats.todaySeconds);
  const liveTotal = Math.max(totalSeconds, stats.totalSeconds);

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Main KPI Grid */}
      <div className="duo-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-black text-duo-text">
              📊 Statistik Belajar ({stats.targetLang})
            </h1>
            <p className="text-xs text-duo-muted">
              Waktu belajar tersinkron lintas HP &amp; Laptop via Supabase
            </p>
          </div>
          <span className="rounded-full border border-duo-blue/40 bg-duo-blue/15 px-3 py-1 text-xs font-extrabold text-duo-blue">
            CEFR {stats.cefrLevel} · TOEFL {stats.toeflTrack}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-lg font-black text-duo-blue">
              ⏱️ {formatStudyDuration(liveToday)}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Belajar Hari Ini
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-lg font-black text-duo-yellow">
              ⏳ {formatStudyDuration(liveTotal)}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Total Waktu Belajar
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-2xl font-black text-duo-text">
              {stats.streak} 🔥
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Streak Hari
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-2xl font-black text-duo-green">
              {stats.accuracy7d == null ? '–' : `${stats.accuracy7d}%`}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Akurasi 7 Hari
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-2xl font-black text-duo-text">
              {stats.totalWords}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Total Kosakata
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-2xl font-black text-duo-yellow">
              {stats.dueToday}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Perlu Direview
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-2xl font-black text-duo-blue">
              {stats.newWords + stats.learning}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Sedang Dipelajari
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center">
            <div className="text-2xl font-black text-duo-green">
              {stats.mature}
            </div>
            <div className="mt-0.5 text-[11px] font-bold text-duo-muted">
              Hafal Kuat (≥21h)
            </div>
          </div>
        </div>
      </div>

      {/* Exam Readiness Gauge & Countdown */}
      {stats.readiness && (
        <div className="duo-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-duo-text">
                🎯 Exam &amp; English Readiness Index
              </h2>
              <p className="text-xs text-duo-muted">
                Gabungan retensi SM-2, cakupan modul, akurasi 7 hari, dan konsistensi belajar
              </p>
            </div>
            <div className="flex items-center gap-3">
              {stats.targetScore && (
                <span className="rounded-lg border border-duo-yellow/40 bg-duo-yellow/10 px-2.5 py-1 text-xs font-extrabold text-duo-yellow">
                  Target: {stats.targetScore}
                </span>
              )}
              {stats.readiness.daysRemaining !== null && (
                <span className="rounded-lg border border-duo-blue/40 bg-duo-blue/10 px-2.5 py-1 text-xs font-extrabold text-duo-blue">
                  {stats.readiness.daysRemaining >= 0
                    ? `H-${stats.readiness.daysRemaining}`
                    : 'Target lewat'}
                </span>
              )}
              <div className="text-right">
                <div className="text-2xl font-black text-duo-green tabular-nums">
                  {stats.readiness.overall}%
                </div>
                <div className="text-[10px] font-bold text-duo-muted uppercase">
                  {stats.readiness.statusLabel}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Memori SM-2', val: stats.readiness.components.memory, color: 'bg-duo-green' },
              { label: 'Kurikulum', val: stats.readiness.components.curriculum, color: 'bg-duo-blue' },
              { label: 'Akurasi', val: stats.readiness.components.accuracy, color: 'bg-duo-yellow' },
              { label: 'Konsistensi', val: stats.readiness.components.consistency, color: 'bg-duo-green' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-duo-line bg-duo-bg p-3"
              >
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-duo-muted">{item.label}</span>
                  <span className="text-duo-text">{item.val}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-duo-line">
                  <div
                    className={`h-full rounded-full ${item.color}`}
                    style={{ width: `${Math.max(4, item.val)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7-Day Review Forecast */}
      <div className="duo-card p-5 sm:p-6">
        <h2 className="text-base font-black text-duo-text">
          🗓️ Jadwal Review 7 Hari Ke Depan
        </h2>
        <div className="mt-4 flex h-[130px] items-end gap-2">
          {stats.forecast.map((f, idx) => {
            const pct = Math.max(6, Math.round((f.count / maxForecast) * 100));
            const dayIdx = new Date(`${f.date}T00:00:00`).getDay();
            return (
              <div
                key={f.date}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                <span className="text-xs font-extrabold text-duo-text">
                  {f.count}
                </span>
                <div
                  className={`w-full rounded-t-lg transition-all ${
                    idx === 0 ? 'bg-duo-green' : 'bg-duo-blue'
                  }`}
                  style={{ height: `${Math.min(82, pct)}%` }}
                />
                <span className="text-[11px] font-bold text-duo-muted">
                  {idx === 0 ? 'Hari ini' : DAY_NAMES[dayIdx]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* TOEFL & Speaking Weakness Breakdown */}
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-duo-text">
              🎯 Grafik Kelemahan &amp; Skor TOEFL / Speaking
            </h2>
            <p className="text-xs text-duo-muted">
              Diurutkan dari kategori terlemah agar tahu fokus latihan berikutnya
            </p>
          </div>
          {stats.toeflSummary.latestEstimatedScore != null && (
            <div className="rounded-xl border-2 border-duo-green/45 bg-duo-green/12 px-3 py-1.5 text-right">
              <div className="text-[10px] font-extrabold text-duo-muted uppercase">
                {stats.toeflSummary.latestEstimatedContext || 'Estimasi Skor Terakhir'}
              </div>
              <div className="text-lg font-black text-duo-green">
                {stats.toeflSummary.latestEstimatedDisplay ||
                  stats.toeflSummary.latestEstimatedScore}
              </div>
            </div>
          )}
        </div>

        {stats.toeflSummary.sectionBreakdown.length === 0 ? (
          <p className="mt-4 text-center text-sm text-duo-muted">
            Belum ada riwayat tes TOEFL atau Speaking. Mulai simulasi di menu{' '}
            <b>TOEFL Center</b> atau <b>Speaking Studio</b>!
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {stats.toeflSummary.sectionBreakdown.map((sec) => {
              const barColor =
                sec.avgPercent >= 80
                  ? 'bg-duo-green'
                  : sec.avgPercent >= 60
                    ? 'bg-duo-yellow'
                    : 'bg-duo-red';
              return (
                <div key={sec.section} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span className="text-duo-text">
                      {SECTION_LABELS[sec.section] || sec.section}{' '}
                      <span className="font-normal text-duo-muted">
                        ({sec.attempts}x)
                      </span>
                    </span>
                    <span className="text-duo-text">{sec.avgPercent}%</span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-duo-line">
                    <div
                      className={`h-full rounded-full ${barColor} transition-all`}
                      style={{ width: `${Math.max(4, sec.avgPercent)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top L1 & Grammar Error Patterns */}
      {stats.errorPatterns && stats.errorPatterns.length > 0 && (
        <div className="duo-card p-5 sm:p-6">
          <h2 className="text-base font-black text-duo-text">
            ⚠️ Pola Kesalahan Berulang (Indo L1 &amp; Grammar)
          </h2>
          <p className="mt-0.5 text-xs text-duo-muted">
            Otomatis direkam dari latihan TOEFL, Writing Lab, dan Speaking Studio
          </p>
          <div className="mt-3 divide-y divide-duo-line">
            {stats.errorPatterns.map((ep) => (
              <div
                key={ep.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-duo-text">
                      {ep.grammar_tag}
                    </span>
                    <span className="rounded bg-duo-card-sub px-1.5 py-0.5 text-[10px] font-bold text-duo-muted uppercase">
                      {ep.source_module}
                    </span>
                  </div>
                  {ep.last_example && (
                    <div className="mt-0.5 truncate text-xs text-duo-muted">
                      {ep.last_example}
                    </div>
                  )}
                </div>
                <span className="shrink-0 rounded-lg bg-duo-red/15 px-2.5 py-1 text-xs font-extrabold text-duo-red">
                  {ep.mistake_count}x
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hardest Words */}
      <div className="duo-card p-5 sm:p-6">
        <h2 className="text-base font-black text-duo-text">
          😵 Kata Paling Sering Salah (Lapses)
        </h2>
        {stats.hardest.length === 0 ? (
          <p className="mt-3 text-center text-sm text-duo-muted">
            Belum ada kata yang sering salah. Mantap!
          </p>
        ) : (
          <div className="mt-3 divide-y divide-duo-line">
            {stats.hardest.map((h) => (
              <div
                key={h.word}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div>
                  <div className="font-extrabold text-duo-text">
                    {h.word}{' '}
                    {h.ipa && (
                      <span className="font-mono text-xs text-duo-blue">
                        {h.ipa}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-duo-muted">{h.meaning}</div>
                </div>
                <span className="rounded-lg bg-duo-red/15 px-2.5 py-1 text-xs font-extrabold text-duo-red">
                  salah {h.lapses}x
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
