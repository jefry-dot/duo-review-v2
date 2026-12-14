'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, PlayCircle, Trash2 } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { PlacementTestFlow } from '@/components/learn/PlacementTestFlow';
import { AiAdvisorDrawer } from '@/components/learn/AiAdvisorDrawer';
import {
  GuidedLessonStepper,
  type GuidedPackage,
  type LessonSessionState,
  type StoredLessonCheckpoint,
} from '@/components/learn/GuidedLessonStepper';
import { ENGLISH_CORE_MODULES } from '@/lib/curriculum/english-core';
import { TOEFL_MODULES } from '@/lib/curriculum/toefl-modules';
import {
  RUSSIAN_STEPS,
  type CurriculumModule,
  type RussianLetter,
} from '@/lib/curriculum/russian-steps';
import { ENABLE_MULTILANG } from '@/lib/feature-flags';

export default function LearnPage() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [loadingTitle, setLoadingTitle] = useState('');
  const [session, setSession] = useState<LessonSessionState | null>(null);
  const [completedMods, setCompletedMods] = useState<Set<string>>(new Set());
  const [savedCheckpoint, setSavedCheckpoint] =
    useState<StoredLessonCheckpoint | null>(null);

  const isRussian = ENABLE_MULTILANG && profile.target_lang === 'Russian';
  const isEnglish = !ENABLE_MULTILANG || profile.target_lang === 'English';

  const [englishTrackTab, setEnglishTrackTab] = useState<'core' | 'toefl'>(
    profile.learning_track === 'general' ? 'core' : 'toefl'
  );

  // Load completed modules & latest active checkpoint (Supabase -> localStorage fallback)
  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      const [progRes, cpRes] = await Promise.all([
        fetch('/api/ai/guided-lesson', { cache: 'no-store' }).catch(() => null),
        fetch('/api/lesson-checkpoints', { cache: 'no-store' }).catch(() => null),
      ]);

      if (!active) return;

      if (progRes && progRes.ok) {
        const data = (await progRes.json()) as {
          progress?: Array<{ module_id: string; completed: boolean }>;
        };
        setCompletedMods(
          new Set(
            (data.progress || [])
              .filter((p) => p.completed)
              .map((p) => p.module_id)
          )
        );
      }

      let resolvedCp: StoredLessonCheckpoint | null = null;
      if (cpRes && cpRes.ok) {
        const cpData = (await cpRes.json()) as {
          checkpoint?: {
            lesson_key: string;
            module_id: string;
            lesson_title: string;
            current_step: 2 | 3;
            slide_idx: number;
            quiz_idx: number;
            quiz_score: number;
            payload_json: StoredLessonCheckpoint['payload'];
          } | null;
        };
        if (cpData.checkpoint?.payload_json?.pkg) {
          resolvedCp = {
            lessonKey: cpData.checkpoint.lesson_key,
            moduleId: cpData.checkpoint.module_id || '',
            lessonTitle: cpData.checkpoint.lesson_title,
            currentStep: cpData.checkpoint.current_step === 3 ? 3 : 2,
            slideIdx: Number(cpData.checkpoint.slide_idx) || 0,
            quizIdx: Number(cpData.checkpoint.quiz_idx) || 0,
            quizScore: Number(cpData.checkpoint.quiz_score) || 0,
            payload: cpData.checkpoint.payload_json,
          };
        }
      }

      if (!resolvedCp) {
        try {
          const raw = window.localStorage.getItem(
            `duo_lesson_cp_${profile.target_lang}`
          );
          if (raw) {
            const parsed = JSON.parse(raw) as StoredLessonCheckpoint;
            if (parsed?.payload?.pkg) resolvedCp = parsed;
          }
        } catch {
          // Ignore invalid JSON
        }
      }

      if (active) setSavedCheckpoint(resolvedCp);
    };

    void loadInitial();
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
        return;
      }

      const pkg = data as GuidedPackage;
      const lessonKey =
        payload.modId ||
        `custom_${payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60)}`;

      setSession({
        lessonKey,
        modId: payload.modId || '',
        pkg,
        letters: payload.letters || [],
        step: 2,
        slideIdx: 0,
        quizIdx: 0,
        quizScore: 0,
      });
      setSavedCheckpoint(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setLoadingTitle('');
    }
  };

  const resumeCheckpoint = () => {
    if (!savedCheckpoint?.payload?.pkg) return;
    setSession({
      lessonKey: savedCheckpoint.lessonKey,
      modId: savedCheckpoint.moduleId,
      pkg: savedCheckpoint.payload.pkg,
      letters: savedCheckpoint.payload.letters || [],
      step: savedCheckpoint.currentStep,
      slideIdx: savedCheckpoint.slideIdx,
      quizIdx: savedCheckpoint.quizIdx,
      quizScore: savedCheckpoint.quizScore,
    });
    setSavedCheckpoint(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const discardCheckpoint = async () => {
    const key = savedCheckpoint?.lessonKey;
    setSavedCheckpoint(null);
    try {
      window.localStorage.removeItem(`duo_lesson_cp_${profile.target_lang}`);
    } catch {
      // Ignore
    }
    if (key) {
      await fetch(
        `/api/lesson-checkpoints?lessonKey=${encodeURIComponent(key)}`,
        { method: 'DELETE' }
      ).catch(() => undefined);
    }
  };

  const catalogModules: CurriculumModule[] = isRussian
    ? RUSSIAN_STEPS
    : isEnglish
      ? englishTrackTab === 'core'
        ? ENGLISH_CORE_MODULES
        : TOEFL_MODULES
      : [];

  const activeNumericStep = loadingTitle ? 2 : session ? session.step : 1;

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

      {/* LOADING STATE */}
      {loadingTitle && (
        <div className="duo-card p-10 text-center animate-fade-in">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
          <h2 className="text-base font-black text-duo-text">{loadingTitle}</h2>
          <p className="mt-1 text-xs text-duo-muted">
            Coach AI menyusun konsep, rumus kunci, dan latihan soal sesuai level{' '}
            <b>{profile.cefr_level}</b>...
          </p>
        </div>
      )}

      {/* ACTIVE LESSON (STEPS 2..4) */}
      {!loadingTitle && session && (
        <GuidedLessonStepper
          session={session}
          onChangeSession={setSession}
          onExit={(snapshot) => {
            setSession(null);
            setSavedCheckpoint(snapshot);
          }}
          onCompleted={(id) =>
            setCompletedMods((prev) => new Set(prev).add(id))
          }
        />
      )}

      {/* STEP 1: CATALOG, CHECKPOINT RESUME, PLACEMENT & ADVISOR */}
      {!loadingTitle && !session && (
        <div className="space-y-4">
          {/* Resume Active Checkpoint Banner */}
          {savedCheckpoint && (
            <div className="duo-card flex flex-wrap items-center justify-between gap-3 border-duo-green/50 bg-duo-green/10 p-4">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-black text-duo-green uppercase">
                  ⏯️ Lanjutkan Kelas Terakhir (Sinkron Lintas Perangkat)
                </div>
                <div className="mt-0.5 text-sm font-black text-duo-text">
                  {savedCheckpoint.lessonTitle}
                </div>
                <div className="text-xs text-duo-muted">
                  Terakhir di Langkah {savedCheckpoint.currentStep} (
                  {savedCheckpoint.currentStep === 2
                    ? `Kartu #${savedCheckpoint.slideIdx + 1}`
                    : `Soal #${savedCheckpoint.quizIdx + 1}`}
                  )
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resumeCheckpoint}
                  className="duo-btn duo-btn-primary text-xs"
                >
                  <PlayCircle className="h-4 w-4" /> Lanjutkan
                </button>
                <button
                  type="button"
                  onClick={() => void discardCheckpoint()}
                  title="Hapus checkpoint"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-duo-line text-duo-muted hover:border-duo-red hover:text-duo-red"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {isEnglish && <PlacementTestFlow />}

          <AiAdvisorDrawer
            onStartTopic={(title, topicPrompt) =>
              void startGuidedLesson({ title, topic: topicPrompt })
            }
          />

          {/* Structured Curriculum Catalog */}
          <div className="duo-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-duo-text">
                  📚 Kurikulum Terstruktur{' '}
                  {isEnglish ? 'Bahasa Inggris' : profile.target_lang}
                </h2>
                <p className="text-xs text-duo-muted">
                  Pilih jalur Track A (Practical &amp; Workplace) atau Track B (TOEFL Mastery) — progres tersimpan otomatis.
                </p>
              </div>

              {isEnglish && (
                <div className="flex rounded-xl border border-duo-line bg-duo-bg p-1 text-xs font-extrabold">
                  <button
                    type="button"
                    onClick={() => setEnglishTrackTab('core')}
                    className={`rounded-lg px-3 py-1.5 transition ${
                      englishTrackTab === 'core'
                        ? 'bg-duo-blue text-white'
                        : 'text-duo-muted hover:text-duo-text'
                    }`}
                  >
                    💼 Track A: Practical ({ENGLISH_CORE_MODULES.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnglishTrackTab('toefl')}
                    className={`rounded-lg px-3 py-1.5 transition ${
                      englishTrackTab === 'toefl'
                        ? 'bg-duo-blue text-white'
                        : 'text-duo-muted hover:text-duo-text'
                    }`}
                  >
                    🎯 Track B: TOEFL ({TOEFL_MODULES.length})
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {catalogModules.map((mod) => {
                const done = completedMods.has(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() =>
                      void startGuidedLesson({
                        title: `${mod.num}: ${mod.title}`,
                        topic: `${mod.title} — ${mod.desc}`,
                        presetItems: mod.words,
                        letters: mod.letters,
                        modId: mod.id,
                      })
                    }
                    className={`flex flex-col justify-between rounded-2xl border-2 p-4 text-left transition ${
                      done
                        ? 'border-duo-green/50 bg-duo-green/[0.07] hover:border-duo-green'
                        : 'border-duo-line bg-duo-bg hover:border-duo-blue'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-duo-card-sub px-2 py-0.5 text-[10px] font-black text-duo-blue uppercase">
                          {mod.num}
                          {mod.category ? ` · ${mod.category}` : ''}
                        </span>
                        {done && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-duo-green">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Selesai
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-sm font-black text-duo-text">
                        {mod.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-duo-muted">
                        {mod.desc}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[11px] font-extrabold">
                      <span className="text-duo-muted">
                        {mod.words.length} kosakata inti
                      </span>
                      <span className="text-duo-blue">
                        {done ? 'Ulangi →' : 'Mulai Belajar →'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
