'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Brain,
  CheckCircle2,
  Compass,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { TOEFL_MODULES } from '@/lib/curriculum/toefl-modules';
import {
  RUSSIAN_STEPS,
  type CurriculumModule,
  type RussianLetter,
} from '@/lib/curriculum/russian-steps';
import { FormattedToeflPrompt } from '@/lib/format-prompt';
import { isAnswerMatch } from '@/lib/answer-matcher';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import {
  formatStudyDuration,
  todayDateString,
  type CefrLevel,
} from '@/types/database';

interface GuidedItem {
  word: string;
  meaning: string;
  ipa?: string;
  notes: string;
  example: string;
  exampleTranslation: string;
  tip: string;
}

interface GuidedQuiz {
  question: string;
  options: string[];
  answer: string;
  trick: string;
}

interface GuidedPackage {
  lessonTitle: string;
  conceptSummary: string;
  keyFormula: string;
  items: GuidedItem[];
  quiz: GuidedQuiz[];
}

interface AdvisorResult {
  diagnosis?: string;
  focusTip?: string;
  recommendations?: Array<{
    title: string;
    badge: string;
    reason: string;
    topicPrompt: string;
  }>;
}

interface PlacementQuestion {
  id: number;
  level: CefrLevel;
  category: string;
  question: string;
  options: string[];
  answer: string;
  trick: string;
}

export default function LearnPage() {
  const { profile, todaySeconds, updateProfileState } = useAppContext();
  const { toast } = useToast();

  // 4-Step Guided Study State
  const [step, setStep] = useState<1 | 'loading' | 2 | 3 | 4>(1);
  const [loadingTitle, setLoadingTitle] = useState('');
  const [customTopic, setCustomTopic] = useState('');
  const [pkg, setPkg] = useState<GuidedPackage | null>(null);
  const [letters, setLetters] = useState<RussianLetter[]>([]);
  const [modId, setModId] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState('');

  // Module progress map from Supabase
  const [completedMods, setCompletedMods] = useState<Set<string>>(new Set());

  // Personal AI Advisor State
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisor, setAdvisor] = useState<AdvisorResult | null>(null);

  // Adaptive Placement Test State
  const [placementOpen, setPlacementOpen] = useState(false);
  const [placementLoading, setPlacementLoading] = useState(false);
  const [placementQs, setPlacementQs] = useState<PlacementQuestion[]>([]);
  const [placementIdx, setPlacementIdx] = useState(0);
  const [placementPicked, setPlacementPicked] = useState<number | null>(null);
  const [placementCorrect, setPlacementCorrect] = useState(0);
  const [placementResult, setPlacementResult] = useState<{
    cefr: CefrLevel;
    scorePercent: number;
    estimatedItp: number;
    estimatedIbt: number;
  } | null>(null);

  const isRussian = profile.target_lang === 'Russian';
  const isEnglish = profile.target_lang === 'English';

  const catalogModules: CurriculumModule[] = isRussian
    ? RUSSIAN_STEPS
    : isEnglish
      ? TOEFL_MODULES
      : [];

  useEffect(() => {
    let active = true;
    fetch('/api/ai/guided-lesson', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            progress?: Array<{ module_id: string; completed: boolean }>;
          } | null
        ) => {
          if (!active || !data?.progress) return;
          setCompletedMods(
            new Set(
              data.progress
                .filter((p) => p.completed)
                .map((p) => p.module_id)
            )
          );
        }
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [profile.target_lang]);

  const startGuidedLesson = async (payload: {
    title: string;
    topic: string;
    presetItems?: CurriculumModule['words'] | null;
    letters?: RussianLetter[];
    modId?: string;
  }) => {
    setStep('loading');
    setLoadingTitle(`Menyiapkan materi "${payload.title}"...`);
    try {
      const res = await fetch('/api/ai/guided-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: payload.title,
          topic: payload.topic,
          presetItems: payload.presetItems || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyiapkan kelas');
        setStep(1);
        return;
      }

      setPkg(data as GuidedPackage);
      setLetters(payload.letters || []);
      setModId(payload.modId || '');
      setSlideIdx(0);
      setQuizIdx(0);
      setQuizScore(0);
      setQuizPicked(null);
      setSaveStatus('');
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      toast('Gagal menghubungi server.');
      setStep(1);
    }
  };

  const askAdvisor = async () => {
    setAdvisorLoading(true);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'advisor',
          customGoal: customTopic.trim(),
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Advisor AI sedang sibuk');
        return;
      }
      setAdvisor(data as AdvisorResult);
    } catch {
      toast('Gagal meminta rekomendasi AI.');
    } finally {
      setAdvisorLoading(false);
    }
  };

  const finishLesson = async (finalScore: number, activePkg: GuidedPackage) => {
    setStep(4);
    playSoundFx('complete');
    setSaveStatus('⏳ Menyimpan kosakata materi ini ke jadwal Review-mu...');

    const totalQ = activePkg.quiz.length;
    const pct = totalQ ? Math.round((finalScore / totalQ) * 100) : 100;

    try {
      let addedCount = 0;
      let skippedCount = 0;
      if (activePkg.items.length > 0) {
        const vocabRes = await fetch('/api/vocab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'bulk',
            targetLang: profile.target_lang,
            unit: activePkg.lessonTitle,
            useAI: false,
            date: todayDateString(),
            items: activePkg.items,
          }),
        });
        if (vocabRes.ok) {
          const vocabData = (await vocabRes.json()) as {
            added?: number;
            skipped?: string[];
          };
          addedCount = Number(vocabData.added) || 0;
          skippedCount = Array.isArray(vocabData.skipped)
            ? vocabData.skipped.length
            : 0;
        }
      }
      if (modId) {
        const modRes = await fetch('/api/ai/guided-lesson', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'complete',
            moduleId: modId,
            score: pct,
          }),
        });
        if (modRes.ok) {
          setCompletedMods((prev) => new Set(prev).add(modId));
        }
      }
      if (addedCount > 0) {
        setSaveStatus(
          `✅ ${addedCount} kosakata baru tersimpan otomatis ke jadwal SM-2 Review${
            skippedCount > 0 ? ` (${skippedCount} kata sudah ada sebelumnya)` : ''
          }!`
        );
      } else if (skippedCount > 0) {
        setSaveStatus(
          `✅ Materi selesai! Seluruh ${skippedCount} kosakata sudah ada di daftar SM-2 Review-mu.`
        );
      } else {
        setSaveStatus('ℹ️ Materi selesai dipelajari.');
      }
    } catch {
      setSaveStatus('ℹ️ Materi selesai dipelajari (gagal sinkronisasi kosakata).');
    }
  };

  // Placement Test handlers
  const startPlacementTest = async () => {
    setPlacementOpen(true);
    setPlacementLoading(true);
    setPlacementResult(null);
    setPlacementIdx(0);
    setPlacementPicked(null);
    setPlacementCorrect(0);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'placement' }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions) || !data.questions.length) {
        toast(data.error || 'Gagal memuat Placement Test.');
        setPlacementOpen(false);
        return;
      }
      setPlacementQs(data.questions as PlacementQuestion[]);
    } catch {
      toast('Gagal memuat Placement Test.');
      setPlacementOpen(false);
    } finally {
      setPlacementLoading(false);
    }
  };

  const handlePlacementNext = async () => {
    const nextIdx = placementIdx + 1;
    if (nextIdx < placementQs.length) {
      setPlacementIdx(nextIdx);
      setPlacementPicked(null);
      return;
    }

    setPlacementLoading(true);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'placement-save',
          correctCount: placementCorrect,
          totalQuestions: placementQs.length,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.cefr) {
        toast(result.error || 'Gagal menyimpan hasil Placement Test. Coba lagi.');
        return;
      }
      setPlacementResult(result);
      updateProfileState({ cefr_level: result.cefr });
      playSoundFx('complete');
      toast(`Level CEFR kamu diperbarui ke ${result.cefr}! 🎉`);
    } catch {
      toast('Gagal menghubungi server saat menyimpan Placement Test.');
    } finally {
      setPlacementLoading(false);
    }
  };

  const activeNumericStep = step === 'loading' ? 2 : step;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* 4-Step Indicator */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-2xl border-2 border-duo-line bg-duo-card-sub p-1.5">
        {[
          { num: 1, label: 'Pilih Materi' },
          { num: 2, label: 'Pahami Materi' },
          { num: 3, label: 'Latihan Soal' },
          { num: 4, label: 'Selesai' },
        ].map((s) => {
          const active = activeNumericStep === s.num;
          const done = activeNumericStep > s.num;
          return (
            <div
              key={s.num}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-extrabold whitespace-nowrap transition ${
                active
                  ? 'border border-duo-blue/45 bg-duo-blue/15 text-duo-blue'
                  : done
                    ? 'text-duo-green'
                    : 'text-duo-muted'
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-black ${
                  active
                    ? 'bg-duo-blue text-white'
                    : done
                      ? 'bg-duo-green text-[#0b161a]'
                      : 'bg-duo-line text-duo-muted'
                }`}
              >
                {s.num}
              </span>
              <span>{s.label}</span>
            </div>
          );
        })}
      </div>

      {/* STEP 1: CHOOSE MATERIAL + PLACEMENT TEST + ADVISOR + CATALOG */}
      {step === 1 && (
        <div className="space-y-4">
          {/* Placement Test Banner (for English) */}
          {isEnglish && (
            <div className="duo-card flex flex-wrap items-center justify-between gap-3 border-duo-blue/45 bg-gradient-to-r from-duo-card to-duo-blue/10 p-5">
              <div className="max-w-lg">
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-duo-blue uppercase">
                  <Compass className="h-4 w-4" />
                  Adaptive Placement Test (10 Soal)
                </div>
                <h2 className="mt-1 text-base font-black text-duo-text">
                  Cek Level CEFR &amp; Estimasi Skor TOEFL {profile.toefl_track}
                </h2>
                <p className="mt-0.5 text-xs text-duo-muted">
                  Level saat ini: <b className="text-duo-yellow">{profile.cefr_level}</b>. Tes
                  singkat ini otomatis menyesuaikan tingkat kesulitan materi AI untukmu.
                </p>
              </div>
              <button
                type="button"
                onClick={startPlacementTest}
                className="duo-btn duo-btn-blue text-xs"
              >
                🎯 Mulai Placement Test
              </button>
            </div>
          )}

          {/* Custom Topic Card */}
          <div className="duo-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-lg font-black text-duo-text sm:text-xl">
                🎓 Halo @{profile.username}, Mau Belajar Apa Hari Ini?
              </h1>
              <span className="rounded-full border border-duo-blue/40 bg-duo-blue/15 px-2.5 py-0.5 text-xs font-extrabold text-duo-blue">
                Kelas Privat AI
              </span>
            </div>
            <p className="mt-1 text-sm text-duo-muted">
              AI akan menjelaskan <b>konsep &amp; rumus dulu per slide</b>, lalu
              mengujimu dengan <b>4 soal latihan</b> yang langsung tersimpan ke SM-2 Review!
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!customTopic.trim()) {
                  toast('Ketik dulu topik yang ingin kamu pelajari ya!');
                  return;
                }
                void startGuidedLesson({
                  title: customTopic.trim(),
                  topic: customTopic.trim(),
                });
              }}
              className="duo-card-sub mt-4 space-y-3 border-duo-blue/40 p-4"
            >
              <label className="block text-xs font-extrabold text-duo-blue uppercase">
                ✍️ Ketik Materi Bebas yang Ingin Kamu Pelajari
              </label>
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder={
                  isRussian
                    ? 'Contoh: Ungkapan memesan kopi di Rusia / Huruf Cyrillic dasar...'
                    : isEnglish
                      ? 'Contoh: Bedanya Although vs Despite / Reduced Relative Clause TOEFL...'
                      : `Topik ${profile.target_lang} yang ingin kamu pelajari...`
                }
                className="duo-input"
              />
              <button
                type="submit"
                className="duo-btn duo-btn-primary w-full flex-col py-2.5"
              >
                <span>🚀 Mulai Belajar Materi Ini ➡️</span>
                <span className="text-[11px] font-semibold normal-case opacity-90">
                  Konsep + Rumus Kunci + 5 Slide + 4 Soal Latihan
                </span>
              </button>
            </form>

            {/* Personal AI Advisor */}
            <div className="duo-card-sub mt-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-black text-duo-text">
                    <Brain className="h-4 w-4 text-duo-yellow" />
                    Bingung Mulai dari Mana?
                  </div>
                  <p className="text-xs text-duo-muted">
                    Personal AI menganalisis kata tersulit &amp; hasil TOEFL-mu di database
                  </p>
                </div>
                <button
                  type="button"
                  disabled={advisorLoading}
                  onClick={askAdvisor}
                  className="rounded-xl border-2 border-duo-yellow/60 bg-duo-yellow/12 px-3 py-2 text-xs font-extrabold text-duo-yellow transition hover:bg-duo-yellow hover:text-[#3a2c00]"
                >
                  {advisorLoading ? 'Menganalisis...' : '🔍 Minta Rekomendasi AI'}
                </button>
              </div>

              {advisor && (
                <div className="mt-4 space-y-3 animate-fade-in">
                  <div className="rounded-xl border border-duo-line border-l-4 border-l-duo-blue bg-duo-bg p-3.5 text-sm leading-relaxed">
                    <div className="mb-1 text-xs font-black text-duo-blue">
                      🩺 Diagnosis Database Belajarmu
                    </div>
                    <p>{advisor.diagnosis}</p>
                    {advisor.focusTip && (
                      <p className="mt-2 border-t border-duo-line pt-2 text-xs text-duo-muted">
                        💡 <b className="text-duo-yellow">Strategi AI:</b>{' '}
                        {advisor.focusTip}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {(advisor.recommendations || []).map((rec, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-duo-line bg-duo-bg p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <b className="text-sm text-duo-text">
                            {i + 1}. {rec.title}
                          </b>
                          <span className="rounded-md bg-duo-yellow/15 px-2 py-0.5 text-[11px] font-bold text-duo-yellow">
                            {rec.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-duo-muted">
                          {rec.reason}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void startGuidedLesson({
                              title: rec.title,
                              topic: rec.topicPrompt || rec.title,
                            })
                          }
                          className="duo-btn duo-btn-primary mt-2.5 w-full py-2 text-xs"
                        >
                          🚀 Pelajari Materi Ini ➡️
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Ready-made Catalog Modules */}
          {catalogModules.length > 0 && (
            <div className="duo-card p-5 sm:p-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-black text-duo-text">
                  {isRussian
                    ? '🇷🇺 Jalur 6 Tahap Bahasa Rusia (33 Huruf Cyrillic)'
                    : '📚 Kurikulum 12 Modul Inti TOEFL (Terbuka Bebas Pilih)'}
                </h2>
                <span className="text-xs font-extrabold text-duo-green">
                  {
                    catalogModules.filter((m) => completedMods.has(m.id)).length
                  }{' '}
                  / {catalogModules.length} selesai
                </span>
              </div>

              <div className="space-y-2.5">
                {catalogModules.map((m) => {
                  const done = completedMods.has(m.id);
                  return (
                    <div
                      key={m.id}
                      onClick={() =>
                        void startGuidedLesson({
                          title: `${m.num}: ${m.title}`,
                          topic: `${m.title} (${m.desc})`,
                          presetItems: m.words,
                          letters: m.letters,
                          modId: m.id,
                        })
                      }
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-3.5 transition hover:border-duo-blue ${
                        done
                          ? 'border-duo-green/45 bg-duo-green/[0.06]'
                          : 'border-duo-line bg-duo-card-sub'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-black ${
                              done
                                ? 'bg-duo-green/20 text-duo-green'
                                : 'bg-duo-blue/15 text-duo-blue'
                            }`}
                          >
                            {done ? `✅ ${m.num}` : `📖 ${m.num}`}
                          </span>
                          {m.category && (
                            <span className="rounded-md bg-duo-bg px-2 py-0.5 text-[10px] font-bold text-duo-muted">
                              {m.category}
                            </span>
                          )}
                          <b className="text-sm text-duo-text">{m.title}</b>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-duo-muted">
                          {m.desc}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-xl border border-duo-green/50 px-3 py-1.5 text-xs font-extrabold text-duo-green">
                        Mulai ➡️
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* LOADING STEP */}
      {step === 'loading' && (
        <div className="duo-card p-10 text-center animate-fade-in">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
          <h2 className="text-lg font-black text-duo-text">{loadingTitle}</h2>
          <p className="mt-1 text-sm text-duo-muted">
            Menyusun penjelasan konsep, rumus cepat 5 detik, contoh kalimat, dan 4 soal uji pemahaman...
          </p>
        </div>
      )}

      {/* STEP 2: CONCEPT & VOCAB SLIDES */}
      {step === 2 && pkg && (
        <div className="duo-card p-5 sm:p-6 animate-fade-in">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="rounded-full border border-duo-blue/40 bg-duo-blue/15 px-3 py-1 text-xs font-extrabold text-duo-blue">
              {slideIdx === 0
                ? `Slide 1 / ${1 + pkg.items.length} · Konsep & Rumus Inti`
                : `Slide ${slideIdx + 1} / ${1 + pkg.items.length} · Materi #${slideIdx}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setPkg(null);
                setStep(1);
              }}
              className="rounded-lg border border-duo-line px-2.5 py-1 text-xs font-bold text-duo-muted hover:text-duo-text"
            >
              🔄 Ganti Materi
            </button>
          </div>

          <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-duo-line">
            <div
              className="h-full rounded-full bg-duo-blue transition-all duration-300"
              style={{
                width: `${Math.round(
                  ((slideIdx + 1) / (1 + pkg.items.length)) * 100
                )}%`,
              }}
            />
          </div>

          {slideIdx === 0 ? (
            <div className="duo-card-sub space-y-4 p-5">
              <div>
                <div className="text-xs font-black text-duo-blue uppercase">
                  📘 Penjelasan Konsep Materi
                </div>
                <h2 className="mt-1 text-xl font-black text-duo-text sm:text-2xl">
                  {pkg.lessonTitle}
                </h2>
                <p className="mt-2.5 whitespace-pre-line text-base leading-relaxed text-duo-text/95">
                  {pkg.conceptSummary}
                </p>
              </div>

              <div className="rounded-xl border border-duo-yellow/45 border-l-4 border-l-duo-yellow bg-duo-yellow/10 p-4">
                <div className="text-xs font-black text-duo-yellow">
                  ⚡ RUMUS KUNCI / TRIK CEPAT:
                </div>
                <div className="mt-1 text-sm font-bold leading-relaxed text-duo-text">
                  {pkg.keyFormula}
                </div>
              </div>

              {letters.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-extrabold text-duo-muted">
                    🔤 Ketuk Huruf Rusia untuk Mendengar Bunyinya ({letters.length}{' '}
                    huruf):
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {letters.map((l) => (
                      <button
                        key={l.char}
                        type="button"
                        onClick={() => speakBrowser(l.say, 'Russian')}
                        title={l.tip}
                        className="rounded-xl border-2 border-duo-line bg-duo-bg p-2.5 text-center transition hover:border-duo-blue active:scale-95"
                      >
                        <div className="text-xl font-black text-duo-text">
                          {l.char}
                        </div>
                        <div className="letter-cursive text-base text-duo-yellow">
                          {l.char}
                        </div>
                        <div className="mt-1 text-xs font-extrabold text-duo-blue">
                          {l.sound}
                        </div>
                        <div className="truncate text-[10px] text-duo-muted">
                          {l.ex}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            (() => {
              const item = pkg.items[slideIdx - 1];
              if (!item) return null;
              return (
                <div className="duo-card-sub space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-duo-muted uppercase">
                        MATERI {slideIdx} DARI {pkg.items.length}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2.5">
                        <span className="text-2xl font-black text-duo-text sm:text-3xl">
                          {item.word}
                        </span>
                        {item.ipa && (
                          <span className="rounded-lg bg-duo-bg px-2.5 py-1 font-mono text-sm text-duo-blue">
                            {item.ipa}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            speakBrowser(item.word, profile.target_lang)
                          }
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-duo-blue text-white active:scale-95"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {item.notes && (
                      <span className="rounded-lg border border-duo-yellow/40 bg-duo-yellow/10 px-2.5 py-1 text-xs font-bold text-duo-yellow">
                        {item.notes}
                      </span>
                    )}
                  </div>

                  <div className="border-t border-duo-line pt-3">
                    <div className="text-xs text-duo-muted">Arti / Makna:</div>
                    <div className="mt-0.5 text-xl font-black text-duo-green">
                      {item.meaning}
                    </div>
                  </div>

                  {item.example && (
                    <div className="rounded-xl border border-duo-line border-l-4 border-l-duo-blue bg-duo-bg p-3.5">
                      <div className="mb-1 text-xs text-duo-muted">
                        Contoh Kalimat:
                      </div>
                      <div className="flex items-center gap-2 text-base font-bold text-duo-text">
                        <span>“{item.example}”</span>
                        <button
                          type="button"
                          onClick={() =>
                            speakBrowser(item.example, profile.target_lang)
                          }
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-duo-blue text-white"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {item.exampleTranslation && (
                        <div className="mt-1 text-sm italic text-duo-muted">
                          “{item.exampleTranslation}”
                        </div>
                      )}
                    </div>
                  )}

                  {item.tip && (
                    <div className="text-sm leading-relaxed text-duo-text">
                      <span className="font-extrabold text-duo-yellow">
                        💡 Catatan Penting:{' '}
                      </span>
                      {item.tip}
                    </div>
                  )}
                </div>
              );
            })()
          )}

          <div className="mt-5 flex gap-3">
            <button
              type="button"
              disabled={slideIdx === 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="duo-btn duo-btn-ghost flex-1"
            >
              <ArrowLeft className="h-4 w-4" />
              Sebelumnya
            </button>
            <button
              type="button"
              onClick={() => {
                if (slideIdx < pkg.items.length) {
                  const next = slideIdx + 1;
                  setSlideIdx(next);
                  const nextWord = pkg.items[next - 1]?.word;
                  if (nextWord) speakBrowser(nextWord, profile.target_lang);
                } else if (pkg.quiz.length > 0) {
                  setQuizIdx(0);
                  setQuizScore(0);
                  setQuizPicked(null);
                  setStep(3);
                } else {
                  void finishLesson(0, pkg);
                }
              }}
              className="duo-btn duo-btn-primary flex-1"
            >
              {slideIdx < pkg.items.length ? (
                <>
                  Lanjut (Next)
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>🎯 Lanjut ke Latihan Soal ➡️</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: COMPREHENSION QUIZ */}
      {step === 3 && pkg && pkg.quiz[quizIdx] && (
        <div className="duo-card p-5 sm:p-6 animate-fade-in">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="rounded-full border border-duo-yellow/50 bg-duo-yellow/12 px-3 py-1 text-xs font-extrabold text-duo-yellow">
              🎯 Uji Pemahaman · Soal {quizIdx + 1} / {pkg.quiz.length}
            </span>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-lg border border-duo-line px-2.5 py-1 text-xs font-bold text-duo-muted hover:text-duo-text"
            >
              📖 Lihat Materi Lagi
            </button>
          </div>

          <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-duo-line">
            <div
              className="h-full rounded-full bg-duo-green transition-all duration-300"
              style={{
                width: `${Math.round(((quizIdx + 1) / pkg.quiz.length) * 100)}%`,
              }}
            />
          </div>

          {(() => {
            const q = pkg.quiz[quizIdx];
            const answered = quizPicked !== null;
            const isOk =
              answered && isAnswerMatch(q.options[quizPicked], q.answer);

            return (
              <div className="space-y-4">
                <div className="rounded-2xl border-2 border-duo-blue/35 border-l-4 border-l-duo-blue bg-duo-blue/[0.08] p-4 text-base font-bold text-duo-text">
                  <FormattedToeflPrompt text={q.question} />
                </div>

                <div className="space-y-2.5">
                  {q.options.map((opt, idx) => {
                    const rightOpt = answered && isAnswerMatch(opt, q.answer);
                    const wrongOpt =
                      answered && quizPicked === idx && !rightOpt;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={answered}
                        onClick={() => {
                          setQuizPicked(idx);
                          const ok = isAnswerMatch(opt, q.answer);
                          if (ok) setQuizScore((s) => s + 1);
                          playSoundFx(ok ? 'correct' : 'wrong');
                        }}
                        className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-base font-bold transition ${
                          rightOpt
                            ? 'border-duo-green bg-duo-green/15 text-duo-text'
                            : wrongOpt
                              ? 'border-duo-red bg-duo-red/15 text-duo-text'
                              : 'border-duo-line bg-duo-bg text-duo-text hover:border-duo-blue/60'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {answered && (
                  <div className="space-y-3 animate-fade-in">
                    <div
                      className={`duo-feedback-box ${
                        isOk ? 'duo-feedback-ok' : 'duo-feedback-bad'
                      }`}
                    >
                      <h3 className="mb-1.5 text-lg font-black">
                        {isOk
                          ? '✅ Mantap! Jawabanmu Tepat'
                          : `❌ Belum Tepat (Jawaban: ${q.answer})`}
                      </h3>
                      <p className="text-duo-text">
                        💡 <b>Pembahasan:</b> {q.trick}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (quizIdx + 1 < pkg.quiz.length) {
                          setQuizIdx((i) => i + 1);
                          setQuizPicked(null);
                        } else {
                          void finishLesson(quizScore, pkg);
                        }
                      }}
                      className="duo-btn duo-btn-primary w-full"
                    >
                      {quizIdx + 1 < pkg.quiz.length
                        ? 'Soal Berikutnya ➡️'
                        : '🏆 Selesai & Simpan ke Review ➡️'}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* STEP 4: COMPLETE & SAVED TO REVIEW */}
      {step === 4 && pkg && (
        <div className="duo-card p-6 text-center animate-fade-in">
          <div className="text-5xl">🏆</div>
          <h1 className="mt-2 text-2xl font-black text-duo-text">
            “{pkg.lessonTitle}” Selesai!
          </h1>
          <p className="mt-2 text-sm text-duo-muted">
            Skor Latihan:{' '}
            <b className="text-duo-green">
              {quizScore} / {pkg.quiz.length} Benar
            </b>{' '}
            · ⏱️ Belajar Hari Ini:{' '}
            <b className="text-duo-blue">{formatStudyDuration(todaySeconds)}</b>
          </p>
          <p className="mt-2 text-sm font-bold text-duo-green">{saveStatus}</p>

          <div className="mt-5 space-y-2 text-left">
            {pkg.items.map((w, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 rounded-xl border border-duo-line bg-duo-card-sub p-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-black text-duo-text">
                    <span>{w.word}</span>
                    {w.ipa && (
                      <span className="font-mono text-xs text-duo-blue">
                        {w.ipa}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => speakBrowser(w.word, profile.target_lang)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded bg-duo-blue text-white"
                    >
                      <Volume2 className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="text-xs text-duo-muted">
                    {w.meaning} {w.example ? `— ${w.example}` : ''}
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-duo-green">
                  <CheckCircle2 className="h-4 w-4" />
                  Review
                </span>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                setPkg(null);
                setStep(1);
              }}
              className="duo-btn duo-btn-blue flex-1"
            >
              📚 Belajar Materi Lain
            </button>
            <Link href="/review" className="duo-btn duo-btn-primary flex-1">
              🧠 Ke Beranda Review
            </Link>
          </div>
        </div>
      )}

      {/* ADAPTIVE PLACEMENT TEST MODAL */}
      {placementOpen && (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-[#0a0f12]/90 p-4 backdrop-blur-md">
          <div className="duo-card max-h-[90dvh] w-full max-w-[600px] overflow-y-auto p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 font-black text-duo-blue">
                <Award className="h-5 w-5" />
                <span>Adaptive Placement Test (CEFR &amp; TOEFL)</span>
              </div>
              <button
                type="button"
                onClick={() => setPlacementOpen(false)}
                className="text-xs font-bold text-duo-muted hover:text-duo-text"
              >
                Tutup ✕
              </button>
            </div>

            {placementLoading ? (
              <div className="py-10 text-center">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-duo-line border-t-duo-blue" />
                <p className="text-sm text-duo-muted">
                  Menyiapkan 10 soal adaptif...
                </p>
              </div>
            ) : placementResult ? (
              <div className="space-y-4 text-center">
                <div className="text-5xl">🎯</div>
                <h2 className="text-2xl font-black text-duo-text">
                  Level Kamu: CEFR{' '}
                  <span className="text-duo-green">{placementResult.cefr}</span>
                </h2>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
                    <div className="text-xl font-black text-duo-blue">
                      {placementResult.scorePercent}%
                    </div>
                    <div className="text-[11px] text-duo-muted">Akurasi</div>
                  </div>
                  <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
                    <div className="text-xl font-black text-duo-green">
                      ~{placementResult.estimatedItp}
                    </div>
                    <div className="text-[11px] text-duo-muted">Est. ITP</div>
                  </div>
                  <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
                    <div className="text-xl font-black text-duo-yellow">
                      ~{placementResult.estimatedIbt}
                    </div>
                    <div className="text-[11px] text-duo-muted">Est. iBT</div>
                  </div>
                </div>
                <p className="text-sm text-duo-muted">
                  Profilmu telah diperbarui otomatis ke <b>CEFR {placementResult.cefr}</b> agar
                  materi AI dan simulasi TOEFL pas dengan kemampuanmu.
                </p>
                <button
                  type="button"
                  onClick={() => setPlacementOpen(false)}
                  className="duo-btn duo-btn-primary w-full"
                >
                  <Sparkles className="h-4 w-4" />
                  Mulai Belajar Sesuai Levelku!
                </button>
              </div>
            ) : placementQs[placementIdx] ? (
              (() => {
                const pq = placementQs[placementIdx];
                const answered = placementPicked !== null;
                const isOk =
                  answered && isAnswerMatch(pq.options[placementPicked], pq.answer);
                return (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs font-extrabold text-duo-muted">
                      <span>
                        Soal {placementIdx + 1} / {placementQs.length} ·{' '}
                        {pq.category}
                      </span>
                      <span className="rounded-md bg-duo-blue/15 px-2 py-0.5 text-duo-blue">
                        Target {pq.level}
                      </span>
                    </div>

                    <div className="rounded-xl border border-duo-blue/35 bg-duo-blue/10 p-4 text-base font-bold text-duo-text">
                      <FormattedToeflPrompt text={pq.question} />
                    </div>

                    <div className="space-y-2">
                      {pq.options.map((opt, idx) => {
                        const right = answered && isAnswerMatch(opt, pq.answer);
                        const wrong =
                          answered && placementPicked === idx && !right;
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={answered}
                            onClick={() => {
                              setPlacementPicked(idx);
                              const ok = isAnswerMatch(opt, pq.answer);
                              if (ok) setPlacementCorrect((c) => c + 1);
                              playSoundFx(ok ? 'correct' : 'wrong');
                            }}
                            className={`block w-full rounded-xl border-2 px-4 py-2.5 text-left text-sm font-bold transition ${
                              right
                                ? 'border-duo-green bg-duo-green/15'
                                : wrong
                                  ? 'border-duo-red bg-duo-red/15'
                                  : 'border-duo-line bg-duo-bg hover:border-duo-blue/60'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {answered && (
                      <div className="space-y-3">
                        <div
                          className={`duo-feedback-box ${
                            isOk ? 'duo-feedback-ok' : 'duo-feedback-bad'
                          }`}
                        >
                          <div className="font-black">
                            {isOk ? '✅ Tepat!' : `❌ Jawaban: ${pq.answer}`}
                          </div>
                          <div className="mt-1 text-sm">{pq.trick}</div>
                        </div>
                        <button
                          type="button"
                          onClick={handlePlacementNext}
                          className="duo-btn duo-btn-primary w-full"
                        >
                          {placementIdx + 1 < placementQs.length
                            ? 'Lanjut Soal Berikutnya ➡️'
                            : 'Lihat Hasil CEFR & Skor TOEFL 🏆'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
