'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, Sparkles, Timer } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ExamCountdownTimer } from '@/components/toefl/ExamCountdownTimer';
import {
  ReadingSplitView,
  type ToeflQuestionItem,
  type ToeflVocabSave,
} from '@/components/toefl/ReadingSplitView';
import {
  AudioOnlyListeningPlayer,
  type ListeningTurn,
} from '@/components/toefl/AudioOnlyListeningPlayer';
import { WritingEditor } from '@/components/toefl/WritingEditor';
import { ToeflMiniMock } from '@/components/toefl/ToeflMiniMock';
import { FormattedToeflPrompt } from '@/lib/format-prompt';
import { isAnswerMatch } from '@/lib/answer-matcher';
import { playSoundFx } from '@/lib/audio-fx';
import { todayDateString } from '@/types/database';

type ToeflTab =
  | 'mock'
  | 'structure'
  | 'error'
  | 'vocab'
  | 'reading'
  | 'listening'
  | 'writing';

const TABS: Array<{ key: ToeflTab; label: string; timerSec: number }> = [
  { key: 'mock', label: '⚡ Mini Mock (15m)', timerSec: 900 },
  { key: 'structure', label: '📐 Structure', timerSec: 240 },
  { key: 'error', label: '🔍 Error [A-D]', timerSec: 240 },
  { key: 'vocab', label: '📖 Academic Vocab', timerSec: 210 },
  { key: 'reading', label: '📄 Long Reading', timerSec: 600 },
  { key: 'listening', label: '🎧 Audio Listening', timerSec: 360 },
  { key: 'writing', label: '✍️ Writing Lab', timerSec: 900 },
];

interface DrillPayload {
  section: ToeflTab;
  topicTag?: string;
  passageTitle?: string;
  paragraphs?: string[];
  dialogueTitle?: string;
  context?: string;
  turns?: ListeningTurn[];
  questions?: ToeflQuestionItem[];
}

export default function ToeflCommandCenterPage() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [tab, setTab] = useState<ToeflTab>('structure');
  const [timedMode, setTimedMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [drill, setDrill] = useState<DrillPayload | null>(null);

  // Standard 5-question drill state (structure / error / vocab)
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());

  // Completion summary
  const [attemptResult, setAttemptResult] = useState<{
    correct: number;
    total: number;
    scorePercent: number;
    estimatedScore: number;
    track: string;
  } | null>(null);

  const elapsedRef = useRef(0);
  const drillAbortRef = useRef<AbortController | null>(null);
  const drillReqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      drillAbortRef.current?.abort();
    };
  }, []);

  const activeTabMeta = TABS.find((t) => t.key === tab) || TABS[0];

  const saveVocabToReview = async (
    vocab: ToeflVocabSave,
    unit: string
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          targetLang: 'English',
          unit,
          useAI: false,
          date: todayDateString(),
          items: [
            {
              word: vocab.word,
              ipa_phonetics: vocab.ipa || '',
              meaning: vocab.meaning,
              example: vocab.example || '',
              exampleTranslation: vocab.exampleTranslation || '',
              notes: vocab.notes || 'TOEFL Key Point',
              source_module: vocab.sourceModule || `toefl_${tab}`,
              grammar_tag: vocab.grammarTag || '',
            },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if ((data.added ?? 0) > 0) {
          toast(`"${vocab.word}" tersimpan ke SM-2 Review! ✅`);
          return true;
        }
        if (Array.isArray(data.skipped) && data.skipped.length > 0) {
          toast(`"${vocab.word}" sudah ada di daftar SM-2 Review.`);
          return true;
        }
        toast('Kosakata belum memiliki arti untuk disimpan.');
        return false;
      }
      toast(data.error || 'Gagal menyimpan kosakata.');
      return false;
    } catch {
      toast('Gagal menghubungi server.');
      return false;
    }
  };

  const generateDrill = async (targetTab: ToeflTab = tab) => {
    if (targetTab === 'writing' || targetTab === 'mock') return;
    drillAbortRef.current?.abort();
    const controller = new AbortController();
    drillAbortRef.current = controller;
    const reqId = ++drillReqIdRef.current;

    setLoading(true);
    setDrill(null);
    setAttemptResult(null);
    setQIdx(0);
    setPicked(null);
    setCorrectCount(0);
    setSavedWords(new Set());
    elapsedRef.current = 0;

    try {
      const res = await fetch('/api/ai/toefl-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: targetTab }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (reqId !== drillReqIdRef.current) return;
      if (!res.ok) {
        toast(data.error || 'Gagal menyusun simulasi TOEFL');
        return;
      }
      setDrill(data as DrillPayload);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId === drillReqIdRef.current) {
        toast('Gagal menghubungi server.');
      }
    } finally {
      if (reqId === drillReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  const finishAttempt = async (finalCorrect: number, totalQ: number) => {
    playSoundFx('complete');
    try {
      const res = await fetch('/api/ai/toefl-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-attempt',
          section: tab,
          topicTag:
            drill?.topicTag ||
            drill?.passageTitle ||
            drill?.dialogueTitle ||
            tab,
          totalQuestions: totalQ,
          correctCount: finalCorrect,
          timeSpentSeconds: elapsedRef.current,
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      setAttemptResult({
        correct: finalCorrect,
        total: totalQ,
        scorePercent:
          data.scorePercent ?? Math.round((finalCorrect / Math.max(1, totalQ)) * 100),
        estimatedScore: data.estimatedScore ?? 0,
        track: data.track || profile.toefl_track,
      });
      toast('Skor simulasi tersimpan ke Grafik Statistik! 📊');
    } catch {
      setAttemptResult({
        correct: finalCorrect,
        total: totalQ,
        scorePercent: Math.round((finalCorrect / Math.max(1, totalQ)) * 100),
        estimatedScore: 0,
        track: profile.toefl_track,
      });
    }
  };

  const standardQs = drill?.questions || [];
  const currentStdQ = standardQs[qIdx];

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Command Center Top Bar */}
      <div className="duo-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black text-duo-text">
                🎯 TOEFL Command Center
              </h1>
              <span className="rounded-md border border-duo-yellow/45 bg-duo-yellow/15 px-2 py-0.5 text-xs font-black text-duo-yellow">
                Track {profile.toefl_track} · {profile.cefr_level}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-duo-muted">
              Simulasi Structure, Error [A-D], Split-Screen Reading, Audio-Only Multi-Speaker Listening &amp; Writing Lab
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {timedMode && drill && !attemptResult && tab !== 'writing' && tab !== 'mock' && (
              <ExamCountdownTimer
                key={`${tab}-${drill.topicTag || drill.passageTitle || drill.dialogueTitle || 'drill'}`}
                totalSeconds={activeTabMeta.timerSec}
                running={true}
                onTickElapsed={(s) => {
                  elapsedRef.current = s;
                }}
                onExpire={() =>
                  toast('⏰ Waktu simulasi habis! Selesaikan soal terakhir.')
                }
              />
            )}

            <button
              type="button"
              onClick={() => setTimedMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                timedMode
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                  : 'border-duo-line bg-duo-bg text-duo-muted'
              }`}
            >
              <Timer className="h-3.5 w-3.5" />
              Timer: {timedMode ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                drillAbortRef.current?.abort();
                drillReqIdRef.current += 1;
                setLoading(false);
                setTab(t.key);
                setDrill(null);
                setAttemptResult(null);
              }}
              className={`shrink-0 rounded-full border-2 px-3.5 py-1.5 text-xs font-extrabold transition ${
                tab === t.key
                  ? 'border-duo-blue bg-duo-blue text-white'
                  : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== 'writing' && tab !== 'mock' && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void generateDrill(tab)}
            className="duo-btn duo-btn-primary mt-4 w-full sm:w-auto sm:min-w-[280px]"
          >
            <Sparkles className="h-4 w-4" />
            {loading
              ? 'Coach AI sedang menyusun paket simulasi...'
              : drill
                ? `Buat Paket ${activeTabMeta.label} Baru`
                : `Mulai Simulasi ${activeTabMeta.label}`}
          </button>
        )}
      </div>

      {/* MINI TOEFL ADAPTIVE MOCK */}
      {tab === 'mock' && (
        <ToeflMiniMock timedMode={timedMode} onSaveVocab={saveVocabToReview} />
      )}

      {/* WRITING LAB */}
      {tab === 'writing' && (
        <WritingEditor timedMode={timedMode} onSaveVocab={saveVocabToReview} />
      )}

      {/* LOADING STATE */}
      {loading && (
        <div className="duo-card p-10 text-center">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
          <p className="text-sm font-bold text-duo-muted">
            Menyusun soal TOEFL autentik sesuai level CEFR {profile.cefr_level}...
          </p>
        </div>
      )}

      {/* ATTEMPT SUMMARY RESULT */}
      {attemptResult && (
        <div className="duo-card p-7 text-center animate-fade-in">
          <div className="text-5xl">🏆</div>
          <h2 className="mt-2 text-2xl font-black text-duo-text">
            Simulasi {activeTabMeta.label} Selesai!
          </h2>
          <div className="mx-auto mt-4 grid max-w-md grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
              <div className="text-xl font-black text-duo-green">
                {attemptResult.correct}/{attemptResult.total}
              </div>
              <div className="text-[11px] text-duo-muted">Benar</div>
            </div>
            <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
              <div className="text-xl font-black text-duo-blue">
                {attemptResult.scorePercent}%
              </div>
              <div className="text-[11px] text-duo-muted">Akurasi</div>
            </div>
            <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
              <div className="text-xl font-black text-duo-yellow">
                {attemptResult.track === 'IBT'
                  ? `${attemptResult.estimatedScore}/30`
                  : `~${attemptResult.estimatedScore}`}
              </div>
              <div className="text-[11px] text-duo-muted">
                Est. {attemptResult.track}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void generateDrill(tab)}
            className="duo-btn duo-btn-primary mt-6"
          >
            🚀 Buat Paket Simulasi Baru
          </button>
        </div>
      )}

      {/* LONG READING SPLIT-SCREEN */}
      {!loading &&
        !attemptResult &&
        drill &&
        tab === 'reading' &&
        drill.paragraphs &&
        drill.questions && (
          <ReadingSplitView
            passageTitle={drill.passageTitle || 'TOEFL Academic Passage'}
            topicTag={drill.topicTag || 'Reading'}
            paragraphs={drill.paragraphs}
            questions={drill.questions}
            onSaveVocab={saveVocabToReview}
            onFinish={finishAttempt}
          />
        )}

      {/* AUDIO-ONLY MULTI-SPEAKER LISTENING */}
      {!loading &&
        !attemptResult &&
        drill &&
        tab === 'listening' &&
        drill.turns &&
        drill.questions && (
          <AudioOnlyListeningPlayer
            dialogueTitle={drill.dialogueTitle || 'Campus Conversation'}
            topicTag={drill.topicTag || 'Listening'}
            context={
              drill.context ||
              'Dengarkan percakapan kampus antara Man dan Woman, catat poin penting, lalu jawab soal.'
            }
            turns={drill.turns}
            questions={drill.questions}
            onSaveVocab={saveVocabToReview}
            onFinish={finishAttempt}
          />
        )}

      {/* STANDARD 5-QUESTION DRILL (STRUCTURE / ERROR [A-D] / VOCAB) */}
      {!loading &&
        !attemptResult &&
        drill &&
        (tab === 'structure' || tab === 'error' || tab === 'vocab') &&
        currentStdQ && (
          <div className="duo-card space-y-4 p-5 sm:p-6 animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="rounded-full border border-duo-blue/40 bg-duo-blue/15 px-3 py-1 text-xs font-extrabold text-duo-blue">
                {currentStdQ.skillTag || activeTabMeta.label}
              </span>
              <span className="text-xs font-extrabold text-duo-muted">
                Soal {qIdx + 1} / {standardQs.length}
              </span>
            </div>

            <div className="rounded-2xl border-2 border-duo-blue/35 border-l-4 border-l-duo-blue bg-duo-blue/[0.08] p-4 text-base font-bold text-duo-text">
              <FormattedToeflPrompt text={currentStdQ.question} />
            </div>

            <div className="space-y-2.5">
              {currentStdQ.options.map((opt, idx) => {
                const answered = picked !== null;
                const isRight =
                  answered && isAnswerMatch(opt, currentStdQ.answer);
                const isWrong = answered && picked === idx && !isRight;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={answered}
                    onClick={() => {
                      setPicked(idx);
                      const ok = isAnswerMatch(opt, currentStdQ.answer);
                      if (ok) {
                        setCorrectCount((c) => c + 1);
                      } else if (currentStdQ.skillTag) {
                        void fetch('/api/error-patterns', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            grammarTag: currentStdQ.skillTag,
                            sourceModule: `toefl_${tab}`,
                            example: currentStdQ.question.slice(0, 140),
                          }),
                        }).catch(() => undefined);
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

            {picked !== null && (
              <div className="space-y-3 animate-fade-in">
                <div
                  className={`duo-feedback-box ${
                    isAnswerMatch(currentStdQ.options[picked], currentStdQ.answer)
                      ? 'duo-feedback-ok'
                      : 'duo-feedback-bad'
                  }`}
                >
                  <h3 className="mb-1.5 text-lg font-black">
                    {isAnswerMatch(
                      currentStdQ.options[picked],
                      currentStdQ.answer
                    )
                      ? '✅ Tepat Sekali!'
                      : `❌ Kurang Tepat (Jawaban: ${currentStdQ.answer})`}
                  </h3>
                  <p>
                    ⚡ <b className="text-duo-yellow">Trik 5 Detik:</b>{' '}
                    {currentStdQ.trick}
                  </p>

                  {currentStdQ.vocabToSave?.word && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-duo-line/70 pt-3 text-sm">
                      <div>
                        📌 <b>{currentStdQ.vocabToSave.word}</b>{' '}
                        {currentStdQ.vocabToSave.ipa && (
                          <span className="font-mono text-xs text-duo-blue">
                            {currentStdQ.vocabToSave.ipa}
                          </span>
                        )}{' '}
                        = {currentStdQ.vocabToSave.meaning}
                      </div>
                      <button
                        type="button"
                        disabled={savedWords.has(currentStdQ.vocabToSave.word)}
                        onClick={async () => {
                          const ok = await saveVocabToReview(
                            {
                              ...currentStdQ.vocabToSave!,
                              sourceModule: `toefl_${tab}`,
                              grammarTag: currentStdQ.skillTag || tab,
                            },
                            `TOEFL ${tab.toUpperCase()}`
                          );
                          if (ok) {
                            setSavedWords((p) =>
                              new Set(p).add(currentStdQ.vocabToSave!.word)
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                      >
                        {savedWords.has(currentStdQ.vocabToSave.word) ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Tersimpan
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3.5 w-3.5" /> Simpan ke Review
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (qIdx + 1 < standardQs.length) {
                      setQIdx((i) => i + 1);
                      setPicked(null);
                    } else {
                      void finishAttempt(correctCount, standardQs.length);
                    }
                  }}
                  className="duo-btn duo-btn-primary w-full"
                >
                  {qIdx + 1 < standardQs.length
                    ? 'Soal Berikutnya ➡️'
                    : 'Selesai & Simpan Skor 🏆'}
                </button>
              </div>
            )}
          </div>
        )}
    </div>
  );
}
