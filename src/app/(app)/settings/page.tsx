'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { SmartAudioButton } from '@/components/ui/SmartAudioButton';
import { ENABLE_MULTILANG } from '@/lib/feature-flags';
import {
  CEFR_LEVELS,
  LEARNING_TRACKS,
  SUPPORTED_LANGUAGES,
  TOEFL_TRACKS,
  type CefrLevel,
  type LearningTrack,
  type ToeflTrack,
} from '@/types/database';

export default function SettingsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const {
    profile,
    advancedMode,
    setAdvancedMode,
    ttsVoicePref,
    setTtsVoicePref,
    updateProfileState,
  } = useAppContext();

  const [targetLang, setTargetLang] = useState(profile.target_lang);
  const [nativeLang, setNativeLang] = useState(profile.native_lang);
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>(profile.cefr_level);
  const [toeflTrack, setToeflTrack] = useState<ToeflTrack>(profile.toefl_track);
  const [dailyGoal, setDailyGoal] = useState(profile.daily_goal_minutes);
  const [learningTrack, setLearningTrack] = useState<LearningTrack>(
    profile.learning_track || 'both'
  );
  const [targetScore, setTargetScore] = useState<string>(
    profile.target_score ? String(profile.target_score) : ''
  );
  const [targetDate, setTargetDate] = useState<string>(
    profile.target_date || ''
  );
  const [saving, setSaving] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    hasGemini: boolean;
    hasGroq: boolean;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.aiStatus) setAiStatus(d.aiStatus);
      })
      .catch(() => undefined);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_lang: targetLang,
          native_lang: nativeLang,
          cefr_level: cefrLevel,
          toefl_track: toeflTrack,
          daily_goal_minutes: Number(dailyGoal) || 30,
          learning_track: learningTrack,
          target_score: targetScore ? Number(targetScore) : null,
          target_date: targetDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan setelan');
        return;
      }
      updateProfileState(data.profile);
      toast('Setelan profil berhasil disimpan');
      router.refresh();
    } catch {
      toast('Gagal menghubungi server');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Mode Tampilan Switcher (Ringan vs Lengkap) */}
      <div className="duo-card-hero p-5 sm:p-6">
        <h2 className="text-base font-bold text-duo-text">
          Mode Tampilan Aplikasi
        </h2>
        <p className="mt-1 text-xs text-duo-muted">
          Pilih tampilan ringan agar fokus hafal kosakata &amp; ngobrol santai, atau buka semua fitur kapan saja.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setAdvancedMode(false);
              toast('Mode Ringan aktif');
            }}
            className={`rounded-[2px] border p-3.5 text-left transition active:scale-[0.99] ${
              !advancedMode
                ? 'border-duo-blue bg-duo-blue/12 text-duo-text'
                : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
            }`}
          >
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Mode Ringan</span>
              {!advancedMode && (
                <span className="border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-0.5 text-[10px] font-semibold text-duo-blue">
                  AKTIF
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-snug text-duo-muted">
              5 menu bersih: Ulang, Kosakata, Terjemah, Ngobrol, &amp; Setelan.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setAdvancedMode(true);
              toast('Mode Lengkap aktif (TOEFL, Reader, Coach AI & Statistik tampil)');
            }}
            className={`rounded-[2px] border p-3.5 text-left transition active:scale-[0.99] ${
              advancedMode
                ? 'border-duo-blue bg-duo-blue/12 text-duo-text'
                : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
            }`}
          >
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Mode Lengkap</span>
              {advancedMode && (
                <span className="border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-0.5 text-[10px] font-semibold text-duo-blue">
                  AKTIF
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-snug text-duo-muted">
              Tampilkan semua fitur lanjutan: Today Hub, Ruang Belajar, TOEFL Center, Reader, Coach AI, &amp; Statistik.
            </p>
          </button>
        </div>
      </div>

      {/* Suara AI (Cewek / Cowok) */}
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-duo-text">
              Suara AI (Pelafalan &amp; Ngobrol)
            </h2>
            <p className="mt-1 text-xs text-duo-muted">
              Pilih suara utama untuk Ulang, Kosakata, Terjemah, dan Ngobrol. Di Dialog 2 Orang, pembicara kedua otomatis memakai suara pasangannya.
            </p>
          </div>
          <SmartAudioButton
            text="Hey! Ready to practice a little English together today?"
            targetLang={profile.target_lang}
            label="Tes Suara"
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-pressed={ttsVoicePref === 'female'}
            onClick={() => {
              setTtsVoicePref('female');
              toast('Suara utama diubah ke Cewek (Kore)');
            }}
            className={`rounded-[2px] border p-3.5 text-left transition active:scale-[0.99] ${
              ttsVoicePref === 'female'
                ? 'border-duo-blue bg-duo-blue/12 text-duo-text'
                : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span>Suara Cewek</span>
              {ttsVoicePref === 'female' && (
                <span className="border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-0.5 text-[10px] font-semibold text-duo-blue">
                  AKTIF
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-duo-muted">
              Kore · Jelas, hangat &amp; santai
            </p>
          </button>

          <button
            type="button"
            aria-pressed={ttsVoicePref === 'male'}
            onClick={() => {
              setTtsVoicePref('male');
              toast('Suara utama diubah ke Cowok (Puck)');
            }}
            className={`rounded-[2px] border p-3.5 text-left transition active:scale-[0.99] ${
              ttsVoicePref === 'male'
                ? 'border-duo-blue bg-duo-blue/12 text-duo-text'
                : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span>Suara Cowok</span>
              {ttsVoicePref === 'male' && (
                <span className="border border-duo-blue/40 bg-duo-blue/15 px-1.5 py-0.5 text-[10px] font-semibold text-duo-blue">
                  AKTIF
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-duo-muted">
              Puck · Natural &amp; ramah
            </p>
          </button>
        </div>
      </div>

      <div className="duo-card p-5 sm:p-6">
        <h1 className="text-lg font-bold text-duo-text">Setelan Akun</h1>
        <p className="mt-1 text-sm text-duo-muted">
          {!advancedMode
            ? 'Atur level Bahasa Inggrismu supaya soal dan obrolan AI terasa pas.'
            : ENABLE_MULTILANG
              ? 'Kosakata, bank soal, dan riwayat chat Coach AI otomatis terpisah rapi per bahasa target.'
              : 'Sesuaikan level CEFR, track TOEFL, dan target belajar harian Bahasa Inggrismu.'}
        </p>

        <div className="duo-card-sub mt-4 space-y-1.5 p-4 text-sm">
          <div>
            <span className="text-duo-muted">Pengguna: </span>
            <b className="font-semibold text-duo-text">@{profile.username}</b>
          </div>
          <div>
            <span className="text-duo-muted">Email: </span>
            <span className="text-duo-text">{profile.email || '-'}</span>
          </div>
          <div className="pt-1">
            {aiStatus === null ? (
              <span className="text-xs text-duo-muted">Memeriksa status AI server...</span>
            ) : aiStatus.active ? (
              <span className="inline-flex items-center gap-1.5 border border-duo-green/40 bg-duo-green/12 px-2.5 py-0.5 text-xs font-semibold text-duo-green">
                AI Aktif ({aiStatus.hasGemini ? 'Gemini 3.8' : ''}
                {aiStatus.hasGemini && aiStatus.hasGroq ? ' + ' : ''}
                {aiStatus.hasGroq ? 'Groq Fallback' : ''})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 border border-duo-yellow/40 bg-duo-yellow/12 px-2.5 py-0.5 text-xs font-semibold text-duo-yellow">
                GEMINI_API_KEYS belum diatur di .env.local (Mode lokal tetap berjalan)
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {ENABLE_MULTILANG ? (
              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Bahasa yang Dipelajari
                </label>
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="duo-input"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-duo-muted">
                  Pilih <b>Russian</b> untuk mengaktifkan menu Kanvas Cyrillic &amp; Kuis 33 Huruf.
                </p>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Bahasa yang Dipelajari
                </label>
                <div className="duo-input flex items-center justify-between bg-duo-card-sub text-duo-text">
                  <span className="font-semibold">English</span>
                  <span className="border border-duo-blue/40 bg-duo-blue/15 px-2 py-0.5 text-[10px] font-semibold text-duo-blue">
                    ENGLISH-FIRST
                  </span>
                </div>
                <p className="mt-1 text-xs text-duo-muted">
                  Mode fokus Bahasa Inggris aktif (General English &amp; TOEFL {toeflTrack}).
                </p>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                Bahasa Penjelasan / Terjemahan
              </label>
              <input
                type="text"
                value={nativeLang}
                onChange={(e) => setNativeLang(e.target.value)}
                className="duo-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                {advancedMode ? 'Level CEFR Saat Ini' : 'Level Bahasa Inggris'}
              </label>
              <select
                value={cefrLevel}
                onChange={(e) => setCefrLevel(e.target.value as CefrLevel)}
                className="duo-input"
              >
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            {advancedMode && (
              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Target Track TOEFL
                </label>
                <select
                  value={toeflTrack}
                  onChange={(e) => setToeflTrack(e.target.value as ToeflTrack)}
                  className="duo-input"
                >
                  {TOEFL_TRACKS.map((t) => (
                    <option key={t} value={t}>
                      TOEFL {t}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {advancedMode && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Fokus Jalur Bahasa Inggris
                </label>
                <select
                  value={learningTrack}
                  onChange={(e) =>
                    setLearningTrack(e.target.value as LearningTrack)
                  }
                  className="duo-input"
                >
                  {LEARNING_TRACKS.map((trk) => (
                    <option key={trk} value={trk}>
                      {trk === 'general'
                        ? 'Practical & Workplace English'
                        : trk === 'toefl'
                          ? 'TOEFL Mastery (ITP / iBT)'
                          : 'Keduanya (General + TOEFL)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Target Belajar Harian (Menit)
                </label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(Number(e.target.value))}
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Target Skor TOEFL (Opsional)
                </label>
                <input
                  type="number"
                  min={10}
                  max={677}
                  placeholder={toeflTrack === 'IBT' ? 'mis. 95 / 120' : 'mis. 550 / 677'}
                  value={targetScore}
                  onChange={(e) => setTargetScore(e.target.value)}
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Target Tanggal Ujian / Deadline
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="duo-input"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="duo-btn duo-btn-primary w-full sm:w-auto sm:min-w-[220px]"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </form>
      </div>
    </div>
  );
}
