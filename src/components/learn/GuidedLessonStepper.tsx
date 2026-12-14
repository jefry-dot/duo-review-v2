'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Volume2 } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { FormattedToeflPrompt } from '@/lib/format-prompt';
import { isAnswerMatch } from '@/lib/answer-matcher';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import { formatStudyDuration, todayDateString } from '@/types/database';
import type { RussianLetter } from '@/lib/curriculum/russian-steps';

export interface GuidedItem {
  word: string;
  meaning: string;
  ipa?: string;
  notes: string;
  example: string;
  exampleTranslation: string;
  tip: string;
}

export interface GuidedQuiz {
  question: string;
  options: string[];
  answer: string;
  trick: string;
}

export interface GuidedPackage {
  lessonTitle: string;
  conceptSummary: string;
  keyFormula: string;
  items: GuidedItem[];
  quiz: GuidedQuiz[];
}

export interface LessonSessionState {
  lessonKey: string;
  modId: string;
  pkg: GuidedPackage;
  letters: RussianLetter[];
  step: 2 | 3 | 4;
  slideIdx: number;
  quizIdx: number;
  quizScore: number;
}

export interface StoredLessonCheckpoint {
  lessonKey: string;
  moduleId: string;
  lessonTitle: string;
  currentStep: 2 | 3;
  slideIdx: number;
  quizIdx: number;
  quizScore: number;
  payload: {
    pkg?: GuidedPackage;
    letters?: RussianLetter[];
  };
}

interface GuidedLessonStepperProps {
  session: LessonSessionState;
  onChangeSession: (next: LessonSessionState) => void;
  onExit: (savedSnapshot: StoredLessonCheckpoint | null) => void;
  onCompleted: (modId: string) => void;
}

export function GuidedLessonStepper({
  session,
  onChangeSession,
  onExit,
  onCompleted,
}: GuidedLessonStepperProps) {
  const { profile, todaySeconds } = useAppContext();
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState('');

  const saveTimerRef = useRef<number | null>(null);
  const finishedRef = useRef(false);

  const { pkg, letters, modId, step, slideIdx, quizIdx, quizScore, lessonKey } =
    session;

  const safeSlideIdx = Math.min(
    Math.max(0, slideIdx),
    Math.max(0, pkg.items.length - 1)
  );
  const safeQuizIdx = Math.min(
    Math.max(0, quizIdx),
    Math.max(0, pkg.quiz.length - 1)
  );

  const buildSnapshot = (
    targetStep: 2 | 3
  ): StoredLessonCheckpoint => ({
    lessonKey,
    moduleId: modId,
    lessonTitle: pkg.lessonTitle,
    currentStep: targetStep,
    slideIdx: safeSlideIdx,
    quizIdx: safeQuizIdx,
    quizScore,
    payload: { pkg, letters },
  });

  // Persist checkpoint cleanly to Supabase + localStorage whenever step/slide/quiz advances
  useEffect(() => {
    if (finishedRef.current || (step !== 2 && step !== 3)) return;
    const localKey = `duo_lesson_cp_${profile.target_lang}`;
    const snapshot: StoredLessonCheckpoint = {
      lessonKey,
      moduleId: modId,
      lessonTitle: pkg.lessonTitle,
      currentStep: step,
      slideIdx: safeSlideIdx,
      quizIdx: safeQuizIdx,
      quizScore,
      payload: { pkg, letters },
    };

    try {
      window.localStorage.setItem(localKey, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota issues
    }

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (finishedRef.current) return;
      void fetch('/api/lesson-checkpoints', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      }).catch(() => undefined);
    }, 350);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [
    step,
    safeSlideIdx,
    safeQuizIdx,
    quizScore,
    lessonKey,
    modId,
    pkg,
    letters,
    profile.target_lang,
  ]);

  const handleExitWithFlush = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (!finishedRef.current && (step === 2 || step === 3)) {
      const snapshot = buildSnapshot(step);
      try {
        window.localStorage.setItem(
          `duo_lesson_cp_${profile.target_lang}`,
          JSON.stringify(snapshot)
        );
      } catch {
        // Ignore
      }
      void fetch('/api/lesson-checkpoints', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify(snapshot),
      }).catch(() => undefined);
      onExit(snapshot);
      return;
    }

    onExit(null);
  };

  const clearCheckpoint = async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      window.localStorage.removeItem(`duo_lesson_cp_${profile.target_lang}`);
    } catch {
      // Ignore
    }
    await fetch(
      `/api/lesson-checkpoints?lessonKey=${encodeURIComponent(lessonKey)}`,
      { method: 'DELETE' }
    ).catch(() => undefined);
  };

  const finishLesson = async (finalScore: number) => {
    finishedRef.current = true;
    onChangeSession({ ...session, step: 4, quizScore: finalScore });
    playSoundFx('complete');
    setSaveStatus('⏳ Menyimpan kosakata materi ini ke jadwal Review-mu...');
    void clearCheckpoint();

    const totalQ = pkg.quiz.length;
    const pct = totalQ ? Math.round((finalScore / totalQ) * 100) : 100;

    try {
      let addedCount = 0;
      let skippedCount = 0;
      if (pkg.items.length > 0) {
        const vocabRes = await fetch('/api/vocab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'bulk',
            targetLang: profile.target_lang,
            unit: pkg.lessonTitle,
            source_module: 'guided_lesson',
            useAI: false,
            date: todayDateString(),
            items: pkg.items,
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
          onCompleted(modId);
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
      setSaveStatus(
        'ℹ️ Materi selesai dipelajari (gagal sinkronisasi kosakata).'
      );
    }
  };

  // STEP 2: STUDY SLIDES
  if (step === 2) {
    const activeItem = pkg.items[safeSlideIdx] || pkg.items[0];
    return (
      <div className="space-y-4 animate-fade-in">
        <div className="duo-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-black text-duo-blue uppercase">
                Langkah 2 · Pahami Konsep &amp; Kosakata
              </span>
              <h1 className="mt-0.5 text-xl font-black text-duo-text">
                {pkg.lessonTitle}
              </h1>
            </div>
            <button
              type="button"
              onClick={handleExitWithFlush}
              className="duo-btn duo-btn-ghost text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Kembali (Progres Tersimpan)
            </button>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-4 text-sm leading-relaxed text-duo-text">
            {pkg.conceptSummary}
          </div>

          {pkg.keyFormula && (
            <div className="rounded-xl border-2 border-duo-yellow/45 bg-duo-yellow/10 p-3.5 text-sm font-extrabold text-duo-yellow">
              ⚡ Rumus Kunci: {pkg.keyFormula}
            </div>
          )}

          {/* Optional Cyrillic letters (only when multilang Russian is active) */}
          {letters.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {letters.map((lt) => (
                <button
                  key={lt.char}
                  type="button"
                  onClick={() => speakBrowser(lt.say, 'Russian')}
                  className="rounded-xl border border-duo-line bg-duo-bg p-3 text-left hover:border-duo-blue"
                >
                  <div className="text-xl font-black text-duo-text">{lt.char}</div>
                  <div className="text-xs font-bold text-duo-blue">{lt.sound}</div>
                  <div className="mt-0.5 text-[11px] text-duo-muted">{lt.ex}</div>
                </button>
              ))}
            </div>
          )}

          {/* Slide Card */}
          {activeItem && (
            <div className="duo-card-sub space-y-3 p-5">
              <div className="flex items-center justify-between text-xs font-extrabold text-duo-muted">
                <span>
                  Kartu {safeSlideIdx + 1} / {pkg.items.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    speakBrowser(activeItem.word, profile.target_lang)
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-duo-blue px-2.5 py-1 text-xs font-extrabold text-white active:scale-95"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Dengar
                </button>
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-2xl font-black text-duo-text">
                  {activeItem.word}
                </span>
                {activeItem.ipa && (
                  <span className="rounded-md bg-duo-bg px-2 py-0.5 font-mono text-sm text-duo-blue">
                    {activeItem.ipa}
                  </span>
                )}
              </div>

              <div className="text-base font-extrabold text-duo-green">
                = {activeItem.meaning}
              </div>

              {activeItem.example && (
                <div className="rounded-xl border border-duo-line bg-duo-bg p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-duo-text">
                      “{activeItem.example}”
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        speakBrowser(activeItem.example, profile.target_lang)
                      }
                      className="shrink-0 rounded-lg border border-duo-line px-2 py-1 text-xs text-duo-blue hover:border-duo-blue"
                      title="Putar contoh kalimat"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {activeItem.exampleTranslation && (
                    <p className="mt-1 text-xs text-duo-muted">
                      {activeItem.exampleTranslation}
                    </p>
                  )}
                </div>
              )}

              {(activeItem.notes || activeItem.tip) && (
                <div className="space-y-1 text-xs text-duo-muted">
                  {activeItem.notes && (
                    <div className="font-bold text-duo-yellow">
                      📌 {activeItem.notes}
                    </div>
                  )}
                  {activeItem.tip && <div>💡 {activeItem.tip}</div>}
                </div>
              )}
            </div>
          )}

          {/* Slide Navigation */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={safeSlideIdx === 0}
              onClick={() =>
                onChangeSession({
                  ...session,
                  slideIdx: Math.max(0, safeSlideIdx - 1),
                })
              }
              className="duo-btn duo-btn-ghost text-xs"
            >
              <ArrowLeft className="h-4 w-4" /> Sebelumnya
            </button>

            {safeSlideIdx + 1 < pkg.items.length ? (
              <button
                type="button"
                onClick={() =>
                  onChangeSession({ ...session, slideIdx: safeSlideIdx + 1 })
                }
                className="duo-btn duo-btn-blue text-xs sm:min-w-[180px]"
              >
                Kartu Berikutnya <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setQuizPicked(null);
                  onChangeSession({
                    ...session,
                    step: 3,
                    quizIdx: 0,
                    quizScore: 0,
                  });
                }}
                className="duo-btn duo-btn-primary text-xs sm:min-w-[200px]"
              >
                Lanjut ke Latihan Soal →
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // STEP 3: QUIZ CHECK
  if (step === 3) {
    const activeQ = pkg.quiz[safeQuizIdx];
    if (!activeQ) {
      return (
        <div className="duo-card p-6 text-center space-y-3">
          <p className="text-sm text-duo-muted">
            Semua soal pada sesi ini sudah selesai.
          </p>
          <button
            type="button"
            onClick={() => void finishLesson(quizScore)}
            className="duo-btn duo-btn-primary"
          >
            Selesaikan &amp; Simpan ke SM-2 🎉
          </button>
        </div>
      );
    }

    const answered = quizPicked !== null;
    const pickedRight =
      answered && isAnswerMatch(activeQ.options[quizPicked], activeQ.answer);

    return (
      <div className="duo-card space-y-4 p-5 sm:p-6 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-duo-muted">
          <span>
            Langkah 3 · Latihan Soal ({safeQuizIdx + 1} / {pkg.quiz.length})
          </span>
          <div className="flex items-center gap-3">
            <span className="text-duo-green">Skor: {quizScore}</span>
            <button
              type="button"
              onClick={handleExitWithFlush}
              className="rounded-lg border border-duo-line px-2 py-1 text-[11px] text-duo-muted hover:text-duo-text"
            >
              Simpan &amp; Keluar
            </button>
          </div>
        </div>

        <div className="text-lg font-bold leading-relaxed text-duo-text">
          <FormattedToeflPrompt text={activeQ.question} />
        </div>

        <div className="space-y-2.5">
          {activeQ.options.map((opt, idx) => {
            const isRight = answered && isAnswerMatch(opt, activeQ.answer);
            const isWrong = answered && quizPicked === idx && !isRight;
            return (
              <button
                key={idx}
                type="button"
                disabled={answered}
                onClick={() => {
                  setQuizPicked(idx);
                  const ok = isAnswerMatch(opt, activeQ.answer);
                  if (ok) {
                    onChangeSession({ ...session, quizScore: quizScore + 1 });
                  }
                  playSoundFx(ok ? 'correct' : 'wrong');
                }}
                className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-base font-bold transition ${
                  isRight
                    ? 'border-duo-green bg-duo-green/15 text-duo-text'
                    : isWrong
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
                pickedRight ? 'duo-feedback-ok' : 'duo-feedback-bad'
              }`}
            >
              <div className="text-base font-black">
                {pickedRight
                  ? '✅ Tepat Sekali!'
                  : `❌ Jawaban Tepat: ${activeQ.answer}`}
              </div>
              <p className="mt-1 text-sm text-duo-text/90">💡 {activeQ.trick}</p>
            </div>

            <button
              type="button"
              onClick={() => {
                const nextQ = safeQuizIdx + 1;
                if (nextQ < pkg.quiz.length) {
                  setQuizPicked(null);
                  onChangeSession({ ...session, quizIdx: nextQ });
                } else {
                  void finishLesson(quizScore);
                }
              }}
              className="duo-btn duo-btn-primary w-full"
            >
              {safeQuizIdx + 1 < pkg.quiz.length
                ? 'Soal Berikutnya →'
                : 'Selesaikan Kelas & Simpan ke SM-2 🎉'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // STEP 4: SUMMARY
  const totalQ = Math.max(1, pkg.quiz.length);
  const pct = Math.round((quizScore / totalQ) * 100);

  return (
    <div className="duo-card space-y-5 p-6 text-center sm:p-8 animate-fade-in">
      <div className="text-6xl">🎉</div>
      <h1 className="text-2xl font-black text-duo-text">
        Kelas Selesai: {pkg.lessonTitle}
      </h1>
      <div className="mx-auto grid max-w-md grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
          <div className="text-xl font-black text-duo-green">
            {quizScore}/{pkg.quiz.length}
          </div>
          <div className="text-duo-muted">Skor Kuis</div>
        </div>
        <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
          <div className="text-xl font-black text-duo-blue">{pct}%</div>
          <div className="text-duo-muted">Akurasi</div>
        </div>
        <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
          <div className="text-xl font-black text-duo-yellow">
            {formatStudyDuration(todaySeconds, true)}
          </div>
          <div className="text-duo-muted">Belajar Hari Ini</div>
        </div>
      </div>

      {saveStatus && (
        <div className="mx-auto max-w-lg rounded-xl border border-duo-green/40 bg-duo-green/10 p-3.5 text-sm font-bold text-duo-text">
          {saveStatus}
        </div>
      )}

      <div className="flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/review" className="duo-btn duo-btn-primary sm:min-w-[200px]">
          🧠 Latih di SM-2 Review
        </Link>
        <button
          type="button"
          onClick={() => onExit(null)}
          className="duo-btn duo-btn-ghost sm:min-w-[200px]"
        >
          Pilih Modul Lainnya
        </button>
      </div>
    </div>
  );
}
