'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Mic, Plus, Sparkles, Volume2, X, Zap } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { WordBankTray } from '@/components/review/WordBankTray';
import { FeedbackBox } from '@/components/review/FeedbackBox';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import { normText, shuffleArray } from '@/lib/sm2';
import {
  todayDateString,
  type MemoryRadarSummary,
  type ReviewQuestion,
} from '@/types/database';

interface SummaryStats {
  targetLang: string;
  totalWords: number;
  dueToday: number;
  overdueCount?: number;
  mature: number;
  reviewsToday: number;
  streak: number;
  memoryRadar?: MemoryRadarSummary;
}

type ViewPhase = 'home' | 'loading' | 'session' | 'done';

export default function ReviewPage() {
  const { profile, advancedMode, setStreak } = useAppContext();
  const { toast } = useToast();

  const [phase, setPhase] = useState<ViewPhase>('home');
  const [summary, setSummary] = useState<SummaryStats | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);

  const [queue, setQueue] = useState<ReviewQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);

  const [answered, setAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [typedInput, setTypedInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [quitModalOpen, setQuitModalOpen] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [sessionMode, setSessionMode] = useState<'due' | 'practice' | 'rescue'>('due');
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickAdding, setQuickAdding] = useState(false);
  const [seedingStarter, setSeedingStarter] = useState(false);
  const pendingGradesRef = useRef<Set<Promise<void>>>(new Set());

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      if (pendingGradesRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingGradesRef.current));
      }
      const today = todayDateString();
      const res = await fetch(
        `/api/review/session?summary=1&date=${encodeURIComponent(today)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as SummaryStats;
        setSummary(data);
        setStreak(data.streak);
      }
    } catch {
      toast('Gagal memuat jadwal review.');
    } finally {
      setLoadingSummary(false);
    }
  }, [setStreak, toast]);

  useEffect(() => {
    let active = true;
    const today = todayDateString();
    fetch(`/api/review/session?summary=1&date=${encodeURIComponent(today)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SummaryStats | null) => {
        if (!active || !data) return;
        setSummary(data);
        setStreak(data.streak);
      })
      .catch(() => {
        if (active) toast('Gagal memuat jadwal review.');
      })
      .finally(() => {
        if (active) setLoadingSummary(false);
      });
    return () => {
      active = false;
    };
  }, [profile.target_lang, setStreak, toast]);

  const currentQuestion = queue[index] || null;

  useEffect(() => {
    if (phase === 'session' && currentQuestion?.type === 'listen' && !answered) {
      const t = window.setTimeout(() => {
        speakBrowser(
          currentQuestion.audio || currentQuestion.word,
          profile.target_lang
        );
      }, 300);
      return () => window.clearTimeout(t);
    }
  }, [phase, currentQuestion, answered, profile.target_lang]);

  const startSession = async (mode: 'due' | 'practice' | 'rescue') => {
    setSessionMode(mode);
    setPhase('loading');
    try {
      const today = todayDateString();
      const limit = mode === 'rescue' ? 10 : advancedMode ? 15 : 8;
      const res = await fetch(
        `/api/review/session?mode=${mode}&limit=${limit}&date=${encodeURIComponent(today)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal memuat sesi review');
        setPhase('home');
        return;
      }

      const qs = (data.questions || []) as ReviewQuestion[];
      if (!qs.length) {
        toast(
          mode === 'due'
            ? 'Tidak ada kata yang perlu direview hari ini 🎉'
            : 'Belum ada kosakata untuk dilatih.'
        );
        setPhase('home');
        return;
      }

      if (data.aiError) {
        toast('Mode bank lokal aktif (AI sedang sibuk)', 3500);
      }

      setQueue(qs);
      setIndex(0);
      setCorrectCount(0);
      setWrongCount(0);
      setAnswered(false);
      setSelectedOptionIdx(null);
      setTypedInput('');
      setPhase('session');
    } catch {
      toast('Gagal memulai sesi review');
      setPhase('home');
    }
  };

  const lockFeedback = (q: ReviewQuestion, ok: boolean, msg: string) => {
    setAnswered(true);
    setIsCorrect(ok);
    setFeedbackMsg(msg);
    if (!q.retry) {
      if (ok) setCorrectCount((c) => c + 1);
      else setWrongCount((w) => w + 1);
    }
    playSoundFx(ok ? 'correct' : 'wrong');
    if (q.type !== 'listen') {
      speakBrowser(q.word, profile.target_lang);
    }
  };

  const handleOptionSelect = (optIdx: number) => {
    if (!currentQuestion || answered) return;
    setSelectedOptionIdx(optIdx);
    const chosen = currentQuestion.options[optIdx];
    const ok = chosen === currentQuestion.answer;
    lockFeedback(
      currentQuestion,
      ok,
      ok ? 'Benar sekali! 🎉' : `Jawaban tepat: ${currentQuestion.answer}`
    );
  };

  const handleCheckFreeAnswer = async (val: string) => {
    if (!currentQuestion || answered || !val.trim()) return;
    setChecking(true);

    const nVal = normText(val);
    const nAns = normText(currentQuestion.answer);

    if (nVal === nAns) {
      setChecking(false);
      lockFeedback(currentQuestion, true, 'Luar biasa! Benar sekali 🎉');
      return;
    }

    try {
      const res = await fetch('/api/review/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check',
          question: currentQuestion,
          userAnswer: val,
        }),
      });
      const data = await res.json();
      lockFeedback(
        currentQuestion,
        Boolean(data.correct),
        data.feedback ||
          (data.correct ? 'Benar!' : `Jawaban tepat: ${currentQuestion.answer}`)
      );
    } catch {
      lockFeedback(
        currentQuestion,
        false,
        `Jawaban tepat: ${currentQuestion.answer}`
      );
    } finally {
      setChecking(false);
    }
  };

  const handleGrade = (grade: 0 | 1 | 3 | 4 | 5) => {
    if (!currentQuestion) return;

    if (!currentQuestion.retry && grade !== 0) {
      // Save SM-2 update asynchronously while tracking in-flight requests and checking HTTP status
      const savePromise = fetch('/api/review/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          cardId: currentQuestion.id,
          grade,
          questionType: currentQuestion.type,
          isCorrect,
          date: todayDateString(),
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const d = await res.json().catch(() => ({}));
            toast(d.error || 'Gagal menyimpan progres SM-2');
          }
        })
        .catch(() => {
          toast('Gagal menyimpan progres SM-2');
        })
        .finally(() => {
          pendingGradesRef.current.delete(savePromise);
        });
      pendingGradesRef.current.add(savePromise);

      if (!isCorrect) {
        const retryCard: ReviewQuestion = {
          ...currentQuestion,
          retry: true,
          options: currentQuestion.options.length
            ? shuffleArray(currentQuestion.options)
            : [],
        };
        setQueue((prev) => [...prev, retryCard]);
      }
    }

    const nextIdx = index + 1;
    const totalLen =
      !currentQuestion.retry && !isCorrect ? queue.length + 1 : queue.length;

    if (nextIdx >= totalLen) {
      playSoundFx('complete');
      setPhase('done');
    } else {
      setIndex(nextIdx);
      setAnswered(false);
      setSelectedOptionIdx(null);
      setTypedInput('');
      setFeedbackMsg('');
    }
  };

  // Keyboard-First Review shortcuts (desktop-friendly; ignores typing inside inputs/textareas)
  const kbStateRef = useRef({
    phase,
    currentQuestion,
    answered,
    isCorrect,
    quitModalOpen,
    handleOptionSelect: (() => {}) as (idx: number) => void,
    handleGrade: (() => {}) as (g: 0 | 1 | 3 | 4 | 5) => void,
    targetLang: profile.target_lang,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = kbStateRef.current;
      if (st.phase !== 'session' || !st.currentQuestion || st.quitModalOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (isTyping) return;

      const key = e.key;
      const q = st.currentQuestion;

      // R or Space replays audio via free browser Web Speech API
      if (key === 'r' || key === 'R') {
        e.preventDefault();
        speakBrowser(q.audio || q.word, st.targetLang);
        return;
      }

      if (!st.answered) {
        if (key === ' ' && q.type === 'listen') {
          e.preventDefault();
          speakBrowser(q.audio || q.word, st.targetLang);
          return;
        }
        // Multiple-choice keys 1..4
        if (q.tokens.length === 0 && q.options.length > 0) {
          const num = Number(key);
          if (num >= 1 && num <= q.options.length) {
            e.preventDefault();
            st.handleOptionSelect(num - 1);
          }
        }
        return;
      }

      // After answering: keyboard SM-2 grading
      if (q.retry) {
        if (key === 'Enter' || key === ' ') {
          e.preventDefault();
          st.handleGrade(0);
        }
        return;
      }

      if (st.isCorrect) {
        if (key === '1') {
          e.preventDefault();
          st.handleGrade(3);
        } else if (key === '2' || key === 'Enter') {
          e.preventDefault();
          st.handleGrade(4);
        } else if (key === '3') {
          e.preventDefault();
          st.handleGrade(5);
        }
      } else if (key === 'Enter' || key === '1' || key === ' ') {
        e.preventDefault();
        st.handleGrade(1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    kbStateRef.current = {
      phase,
      currentQuestion,
      answered,
      isCorrect,
      quitModalOpen,
      handleOptionSelect,
      handleGrade,
      targetLang: profile.target_lang,
    };
  });

  const getQuestionTitle = (q: ReviewQuestion) => {
    const t = profile.target_lang;
    if (q.type === 'listen' && q.options.length > 0 && q.tokens.length === 0) {
      return '🔊 Dengarkan audio & pilih artinya';
    }
    const map: Record<string, string> = {
      mc_meaning: 'Apa arti kata ini?',
      mc_reverse: `Pilih kata ${t} yang tepat`,
      assemble: `🧩 Susun balok kata dalam ${t}`,
      listen: '🔊 Dengarkan & susun kalimatnya',
      cloze: '✏️ Lengkapi kalimat rumpang ini',
      translate: `✍️ Terjemahkan ke ${t}`,
      type_word: `Ketik kata dalam ${t}`,
    };
    return map[q.type] || 'Soal Review';
  };

  if (phase === 'loading') {
    return (
      <div className="duo-card p-10 text-center animate-fade-in">
        <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
        <h2 className="text-lg font-black">Menyiapkan Sesi Review...</h2>
        <p className="mt-1 text-sm text-duo-muted">
          Mengecek Bank Soal cache &amp; menyiapkan latihan adaptif SM-2 untuk{' '}
          <b>{profile.target_lang}</b>.
        </p>
      </div>
    );
  }

  if (phase === 'done') {
    const total = correctCount + wrongCount;
    const pct = total ? Math.round((correctCount / total) * 100) : 100;

    return (
      <div className="duo-card p-8 text-center animate-fade-in">
        <div className="text-6xl">🎉</div>
        <h1 className="mt-3 text-2xl font-black text-duo-text">
          Sesi Review Selesai!
        </h1>
        <p className="mt-3 text-base leading-relaxed text-duo-muted">
          <b className="text-duo-text">{total} kata</b> telah kamu review!
          <br />✅ <b className="text-duo-green">{correctCount} benar</b> · ❌{' '}
          <b className="text-duo-red">{wrongCount} perlu diulang</b>
          <br />
          Akurasi sesi ini:{' '}
          <b className="text-duo-blue">{pct}%</b>
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => {
              setPhase('home');
              void loadSummary();
            }}
            className="duo-btn duo-btn-primary sm:min-w-[170px]"
          >
            Selesai
          </button>
          <button
            type="button"
            onClick={() => void startSession('practice')}
            className="duo-btn duo-btn-blue sm:min-w-[170px]"
          >
            ⚡ Ulang {advancedMode ? 'Lagi' : '8 Kata Lagi'}
          </button>
          <Link
            href="/speaking"
            className="duo-btn duo-btn-ghost sm:min-w-[170px]"
          >
            <Mic className="h-4 w-4 text-duo-green" /> Latih Ucap
          </Link>
        </div>
      </div>
    );
  }

  if (phase === 'session' && currentQuestion) {
    const pct = Math.round((index / Math.max(1, queue.length)) * 100);

    return (
      <div className="space-y-4 animate-fade-in">
        {/* Progress Bar */}
        <div className="flex items-center gap-3">
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-duo-line">
            <div
              className="h-full rounded-full bg-duo-green transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-xs font-extrabold text-duo-muted">
            {index + 1} / {queue.length}
          </span>
        </div>

        {/* Question Card */}
        <div key={`${currentQuestion.id}-${index}`} className="duo-card p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-extrabold tracking-wider text-duo-muted uppercase">
            <span>{getQuestionTitle(currentQuestion)}</span>
            {advancedMode && sessionMode === 'rescue' && (
              <span className="rounded-md bg-duo-yellow/20 px-2 py-0.5 text-[10px] text-duo-yellow normal-case">
                🚑 5-Minute Rescue
              </span>
            )}
            {currentQuestion.practice && (
              <span className="rounded-md bg-duo-blue px-2 py-0.5 text-[10px] text-white normal-case">
                ⚡ Latihan Bebas
              </span>
            )}
            {advancedMode && currentQuestion.cached ? (
              <span className="rounded-md border border-duo-green/50 bg-duo-green/12 px-2 py-0.5 text-[10px] text-duo-green normal-case">
                ⚡ Bank Soal
              </span>
            ) : advancedMode && currentQuestion.ai ? (
              <span className="rounded-md border border-duo-blue/40 bg-duo-blue/15 px-2 py-0.5 text-[10px] text-duo-blue normal-case">
                ✨ AI
              </span>
            ) : null}
            {currentQuestion.retry && (
              <span className="rounded-md bg-duo-yellow/20 px-2 py-0.5 text-[10px] text-duo-yellow normal-case">
                🔁 Pengulangan
              </span>
            )}
          </div>

          {/* Prompt Display */}
          {currentQuestion.type === 'mc_meaning' && (
            <div className="my-3 flex flex-wrap items-center gap-3">
              <span className="text-2xl font-black text-duo-text sm:text-3xl">
                {currentQuestion.prompt}
              </span>
              {currentQuestion.ipa_phonetics && (
                <span className="rounded-lg bg-duo-bg px-2.5 py-1 font-mono text-sm text-duo-blue">
                  {currentQuestion.ipa_phonetics}
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  speakBrowser(currentQuestion.word, profile.target_lang)
                }
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-duo-blue text-white transition active:scale-95"
                title="Dengar pelafalan"
              >
                <Volume2 className="h-5 w-5" />
              </button>
            </div>
          )}

          {(currentQuestion.type === 'mc_reverse' ||
            currentQuestion.type === 'type_word') && (
            <div className="my-3 text-2xl font-black text-duo-text">
              {currentQuestion.prompt}
            </div>
          )}

          {currentQuestion.type === 'listen' && (
            <div className="my-5 text-center">
              <button
                type="button"
                onClick={() =>
                  speakBrowser(
                    currentQuestion.audio || currentQuestion.word,
                    profile.target_lang
                  )
                }
                className="mx-auto inline-flex h-20 w-28 items-center justify-center rounded-2xl bg-duo-blue text-white shadow-lg transition hover:brightness-110 active:scale-95"
              >
                <Volume2 className="h-10 w-10" />
              </button>
              <div className="mt-2 text-xs font-bold text-duo-muted">
                {currentQuestion.options.length > 0 &&
                currentQuestion.tokens.length === 0 &&
                currentQuestion.prompt
                  ? currentQuestion.prompt
                  : 'Ketuk tombol speaker untuk mendengarkan ulang'}
              </div>
            </div>
          )}

          {currentQuestion.type === 'cloze' && (
            <div className="my-3 space-y-2">
              <div className="text-xl font-bold leading-relaxed text-duo-text">
                {currentQuestion.sentence.split('___').map((part, i, arr) => (
                  <React.Fragment key={i}>
                    {part}
                    {i < arr.length - 1 && (
                      <span className="mx-1 inline-block min-w-[72px] border-b-4 border-duo-yellow text-center text-duo-yellow">
                        &nbsp;
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>
              {currentQuestion.hint && (
                <div className="text-sm text-duo-muted">
                  💡 {currentQuestion.hint}
                </div>
              )}
            </div>
          )}

          {(currentQuestion.type === 'translate' ||
            currentQuestion.type === 'assemble') && (
            <div className="my-3 text-xl font-bold leading-relaxed text-duo-text">
              {currentQuestion.prompt}
            </div>
          )}

          {/* Answer Input Widget */}
          {currentQuestion.tokens.length > 0 ? (
            <WordBankTray
              tokens={currentQuestion.tokens}
              targetLang={profile.target_lang}
              disabled={answered}
              submitting={checking}
              onSubmit={handleCheckFreeAnswer}
            />
          ) : currentQuestion.options.length > 0 ? (
            <div className="mt-4 space-y-2.5">
              {currentQuestion.options.map((opt, idx) => {
                const isRightOpt = answered && opt === currentQuestion.answer;
                const isWrongPick =
                  answered && selectedOptionIdx === idx && !isRightOpt;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => handleOptionSelect(idx)}
                    className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-base font-bold transition ${
                      isRightOpt
                        ? 'border-duo-green bg-duo-green/15 text-duo-text'
                        : isWrongPick
                          ? 'border-duo-red bg-duo-red/15 text-duo-text'
                          : 'border-duo-line bg-duo-bg text-duo-text hover:border-duo-blue/60 active:bg-duo-card-sub'
                    }`}
                  >
                    <kbd className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md border border-duo-line bg-duo-card-sub text-xs font-black text-duo-muted sm:inline-flex">
                      {idx + 1}
                    </kbd>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCheckFreeAnswer(typedInput);
              }}
              className="mt-4 space-y-3"
            >
              {currentQuestion.type === 'translate' ? (
                <textarea
                  rows={3}
                  disabled={answered || checking}
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder="Ketik terjemahan..."
                  className="duo-input min-h-[84px]"
                  autoFocus
                />
              ) : (
                <input
                  type="text"
                  disabled={answered || checking}
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder="Ketik jawaban..."
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="duo-input"
                  autoFocus
                />
              )}
              {!answered && (
                <button
                  type="submit"
                  disabled={!typedInput.trim() || checking}
                  className="duo-btn duo-btn-primary w-full"
                >
                  {checking ? 'Mengecek...' : 'Periksa Jawaban'}
                </button>
              )}
            </form>
          )}

          {/* Feedback & SM-2 Rating */}
          {answered && (
            <FeedbackBox
              question={currentQuestion}
              isCorrect={isCorrect}
              message={feedbackMsg}
              targetLang={profile.target_lang}
              onGrade={handleGrade}
            />
          )}
        </div>

        <div className="hidden items-center justify-center gap-4 text-[11px] font-bold text-duo-muted sm:flex">
          <span><kbd className="rounded border border-duo-line bg-duo-card-sub px-1.5 py-0.5">1–4</kbd> Pilih / Nilai SM-2</span>
          <span><kbd className="rounded border border-duo-line bg-duo-card-sub px-1.5 py-0.5">Enter</kbd> Lanjut / Oke</span>
          <span><kbd className="rounded border border-duo-line bg-duo-card-sub px-1.5 py-0.5">R</kbd> Putar Ulang Audio</span>
        </div>

        <button
          type="button"
          onClick={() => setQuitModalOpen(true)}
          className="duo-btn duo-btn-ghost w-full"
        >
          Keluar dari Sesi
        </button>

        <ConfirmModal
          open={quitModalOpen}
          icon="🛑"
          title="Keluar dari Sesi?"
          description="Jawaban yang sudah kamu nilai tetap tersimpan aman di Supabase."
          confirmLabel="Keluar Sesi"
          variant="red"
          onConfirm={() => {
            setQuitModalOpen(false);
            setPhase('home');
            void loadSummary();
          }}
          onCancel={() => setQuitModalOpen(false)}
        />
      </div>
    );
  }

  const handleSoftReschedule = async () => {
    setRescheduling(true);
    try {
      const res = await fetch('/api/review/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'soft-reschedule',
          date: todayDateString(),
          keepCount: 12,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal merapikan antrean.');
        return;
      }
      if ((data.rescheduledCount ?? 0) > 0) {
        toast(
          `✅ ${data.rescheduledCount} kartu disebar halus ke ${data.spreadDays} hari ke depan! Sisa ${data.keptToday} kartu prioritas hari ini.`
        );
        await loadSummary();
      } else {
        toast('Antreanmu sudah rapi (≤12 kartu).');
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setRescheduling(false);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = quickText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length || quickAdding) return;

    setQuickAdding(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          targetLang: profile.target_lang,
          text: quickText,
          unit: 'Duolingo',
          useAI: true,
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan kata.');
        return;
      }
      if (data.added > 0) {
        playSoundFx('correct');
        toast(`✅ ${data.added} kata disimpan & siap diulang!`);
        setQuickText('');
        setShowQuickAdd(false);
        await loadSummary();
      } else if (data.skipped?.length) {
        toast(`Kata sudah ada di daftarmu: ${data.skipped.join(', ')}`);
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setQuickAdding(false);
    }
  };

  const handleSeedQuickStarter = async () => {
    setSeedingStarter(true);
    try {
      const res = await fetch('/api/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'seed-starter-deck',
          date: todayDateString(),
          deckId: 'oxford_core',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        playSoundFx('correct');
        toast(
          data.seededCount > 0
            ? `✅ ${data.seededCount} kata harian siap diulang!`
            : 'Paket kata harian sudah ada di daftarmu.'
        );
        await loadSummary();
      } else {
        toast(data.error || 'Gagal memasang kata harian.');
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setSeedingStarter(false);
    }
  };

  // HOME SCREEN
  const dueToday = summary?.dueToday ?? 0;
  const totalWords = summary?.totalWords ?? 0;
  const quickLineCount = quickText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean).length;

  // MODE RINGAN: Fokus bersih ulang kosakata Duolingo + 1 klik setor kata + 1 klik latih ucap
  if (!advancedMode) {
    const batchSize = Math.min(dueToday, 8);
    return (
      <div className="space-y-4 animate-fade-in">
        {!loadingSummary && totalWords === 0 ? (
          <div className="duo-card p-6 sm:p-8">
            <div className="text-center">
              <div className="text-5xl">🦉</div>
              <h1 className="mt-3 text-2xl font-black text-duo-text">
                Baru selesai main Duolingo?
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-duo-muted">
                Ketik kata Bahasa Inggris yang baru kamu pelajari di bawah. AI otomatis isi arti, cara baca, dan contoh kalimatnya.
              </p>
            </div>

            <form onSubmit={handleQuickAdd} className="mt-5 space-y-3">
              <textarea
                rows={4}
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder={'Satu kata per baris, contoh:\nafford\nschedule\nreluctant\nget used to'}
                className="duo-input min-h-[112px] text-sm"
              />
              <button
                type="submit"
                disabled={quickLineCount === 0 || quickAdding}
                className="duo-btn duo-btn-primary w-full"
              >
                <Sparkles className="h-4 w-4" />
                {quickAdding
                  ? 'AI sedang menyiapkan kartu...'
                  : quickLineCount > 0
                    ? `Simpan ${quickLineCount} Kata & Siap Ulang`
                    : 'Ketik minimal 1 kata di atas'}
              </button>
            </form>

            <div className="mt-5 border-t border-duo-line pt-4 text-center">
              <button
                type="button"
                disabled={seedingStarter}
                onClick={() => void handleSeedQuickStarter()}
                className="text-xs font-extrabold text-duo-blue hover:underline disabled:opacity-50"
              >
                {seedingStarter
                  ? 'Memasang 15 kata harian...'
                  : 'Atau coba dulu pakai 15 kata harian siap pakai →'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="duo-card p-6 text-center sm:p-8">
              <div className="text-xs font-extrabold tracking-widest text-duo-muted uppercase">
                {dueToday > 0 ? 'SIAP DIULANG HARI INI' : 'ANTREAN HARI INI BERES'}
              </div>

              <div className="my-2 text-6xl font-black text-duo-green tabular-nums">
                {loadingSummary ? '–' : dueToday === 0 ? '🎉' : dueToday}
              </div>

              <p className="mx-auto max-w-sm text-sm text-duo-muted">
                {loadingSummary
                  ? 'Menyiapkan kartumu...'
                  : dueToday === 0
                    ? `Keren! Semua ${totalWords} katamu aman hari ini. Mau ulang santai atau setor kata baru?`
                    : `${totalWords} total kata · ${summary?.mature ?? 0} sudah hafal kuat`}
              </p>

              <div className="mx-auto mt-6 flex max-w-md flex-col gap-3">
                {dueToday > 0 ? (
                  <button
                    type="button"
                    disabled={loadingSummary}
                    onClick={() => void startSession('due')}
                    className="duo-btn duo-btn-primary w-full"
                  >
                    Mulai Ulang ({batchSize} Kata · ±2 Menit)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={loadingSummary || totalWords === 0}
                    onClick={() => void startSession('practice')}
                    className="duo-btn duo-btn-primary w-full"
                  >
                    <Zap className="h-4 w-4" />
                    Ulang Acak 8 Kata
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowQuickAdd((v) => !v)}
                    className="duo-btn duo-btn-blue w-full text-xs"
                  >
                    <Plus className="h-4 w-4" /> Setor Kata
                  </button>
                  <Link
                    href="/speaking"
                    className="duo-btn duo-btn-ghost w-full text-xs"
                  >
                    <Mic className="h-4 w-4 text-duo-green" /> Latih Ucap
                  </Link>
                </div>

                {dueToday > 0 && (
                  <button
                    type="button"
                    disabled={loadingSummary}
                    onClick={() => void startSession('practice')}
                    className="mt-1 text-xs font-bold text-duo-muted hover:text-duo-text"
                  >
                    ⚡ Ulang acak kapan saja ({totalWords} kata)
                  </button>
                )}
              </div>
            </div>

            {showQuickAdd && (
              <form
                onSubmit={handleQuickAdd}
                className="duo-card space-y-3 p-5 animate-fade-in"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-duo-blue">
                    ➕ Setor Kata Baru dari Duolingo
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowQuickAdd(false)}
                    className="text-duo-muted hover:text-duo-text"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-xs text-duo-muted">
                  Tulis 1 kata per baris (nggak perlu tulis artinya — AI langsung lengkapi otomatis).
                </p>
                <textarea
                  rows={3}
                  autoFocus
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  placeholder={'afford\nreluctant\nget used to'}
                  className="duo-input min-h-[88px] text-sm"
                />
                <button
                  type="submit"
                  disabled={quickLineCount === 0 || quickAdding}
                  className="duo-btn duo-btn-primary w-full text-sm"
                >
                  <Sparkles className="h-4 w-4" />
                  {quickAdding
                    ? 'Menyimpan & melengkapi arti...'
                    : `Simpan ${quickLineCount || ''} Kata`}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="duo-card p-6 text-center sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-duo-blue/35 bg-duo-blue/12 px-3 py-1 text-xs font-extrabold text-duo-blue">
          <span>Bahasa Aktif: {profile.target_lang}</span>
          <span>·</span>
          <span>CEFR {profile.cefr_level}</span>
        </div>

        <div className="mt-4 text-xs font-extrabold tracking-widest text-duo-muted uppercase">
          KATA PERLU DIREVIEW HARI INI
        </div>

        <div className="my-2 text-6xl font-black text-duo-green tabular-nums">
          {loadingSummary ? '–' : dueToday}
        </div>

        <p className="mx-auto max-w-md text-sm text-duo-muted">
          {loadingSummary
            ? 'Memuat jadwal belajarmu...'
            : totalWords === 0
              ? `Belum ada kosakata untuk ${profile.target_lang}. Tambahkan kata baru, import CSV V1, atau mulai dari Ruang Belajar!`
              : dueToday === 0
                ? 'Review harian selesai! Kamu bisa lanjut latihan bebas kapan saja di bawah.'
                : `Total ${totalWords} kata · ${summary?.mature ?? 0} hafal kuat · ${summary?.reviewsToday ?? 0} direview hari ini`}
        </p>

        <div className="mx-auto mt-6 flex max-w-md flex-col gap-3">
          <button
            type="button"
            disabled={loadingSummary || dueToday === 0}
            onClick={() => void startSession('due')}
            className="duo-btn duo-btn-primary w-full"
          >
            Mulai Sesi Review ({dueToday})
          </button>

          {!loadingSummary && dueToday > 12 && (
            <button
              type="button"
              onClick={() => void startSession('rescue')}
              className="duo-btn duo-btn-yellow w-full"
            >
              🚑 5-Minute Rescue (12 Kartu Prioritas)
            </button>
          )}

          {!loadingSummary && summary?.memoryRadar?.rescueRecommended && (
            <button
              type="button"
              disabled={rescheduling}
              onClick={() => void handleSoftReschedule()}
              className="duo-btn duo-btn-blue w-full text-xs"
            >
              {rescheduling
                ? 'Merapikan jadwal SM-2...'
                : '🗓️ Rapikan Sisa Antrean ke 2–4 Hari (Tanpa Reset SM-2)'}
            </button>
          )}

          <button
            type="button"
            disabled={loadingSummary || totalWords === 0}
            onClick={() => void startSession('practice')}
            className="duo-btn duo-btn-ghost w-full"
          >
            <Zap className="h-4 w-4 text-duo-yellow" />
            Latihan Bebas {totalWords > 0 ? `(${totalWords} Kata)` : '(Kapan Saja)'}
          </button>
        </div>

        {totalWords === 0 && !loadingSummary && (
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link href="/vocab" className="duo-btn duo-btn-blue text-xs">
              📚 Tambah / Import CSV V1
            </Link>
            <Link href="/learn" className="duo-btn duo-btn-yellow text-xs">
              🎓 Mulai Kelas Terarah
            </Link>
          </div>
        )}
      </div>

      {/* Memory Decay Radar */}
      {!loadingSummary && summary?.memoryRadar && totalWords > 0 && (
        <div className="duo-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-duo-text">
                📡 Memory Decay Radar
              </h2>
              <p className="text-xs text-duo-muted">
                Kesehatan retensi memorimu saat ini (0 kuota AI)
              </p>
            </div>
            {summary.memoryRadar.overdueCount > 0 && (
              <span className="rounded-full bg-duo-red/15 px-2.5 py-0.5 text-xs font-extrabold text-duo-red">
                {summary.memoryRadar.overdueCount} lewat jadwal
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl border border-duo-green/35 bg-duo-green/10 p-3">
              <div className="text-2xl font-black text-duo-green tabular-nums">
                {summary.memoryRadar.stable}
              </div>
              <div className="text-[11px] font-bold text-duo-muted">
                Stabil
              </div>
            </div>
            <div className="rounded-xl border border-duo-yellow/35 bg-duo-yellow/10 p-3">
              <div className="text-2xl font-black text-duo-yellow tabular-nums">
                {summary.memoryRadar.fading}
              </div>
              <div className="text-[11px] font-bold text-duo-muted">
                Mulai Menurun
              </div>
            </div>
            <div className="rounded-xl border border-duo-red/35 bg-duo-red/10 p-3">
              <div className="text-2xl font-black text-duo-red tabular-nums">
                {summary.memoryRadar.critical}
              </div>
              <div className="text-[11px] font-bold text-duo-muted">
                Kritis 24 Jam
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="duo-card p-5 sm:p-6">
        <h2 className="text-base font-black text-duo-text">
          🧠 Sistem Belajar Sains (SM-2 Spaced Repetition)
        </h2>
        <ul className="mt-2.5 space-y-1.5 text-sm leading-relaxed text-duo-muted">
          <li>
            • Jawab benar → interval hari bertambah otomatis (1 → 3 → 8 → 20 hari …).
          </li>
          <li>
            • Jawab salah → kata diulang di akhir sesi dan dijadwalkan lagi besok.
          </li>
          <li>
            • Soal tersimpan otomatis di <b>Bank Soal Cache</b> agar hemat kuota AI dan loading secepat kilat.
          </li>
        </ul>
      </div>
    </div>
  );
}
