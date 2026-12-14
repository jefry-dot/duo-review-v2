'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ExamCountdownTimer } from './ExamCountdownTimer';
import { FormattedToeflPrompt } from '@/lib/format-prompt';
import { isAnswerMatch } from '@/lib/answer-matcher';
import { playSoundFx } from '@/lib/audio-fx';
import type { ToeflVocabSave } from './ReadingSplitView';
import {
  todayDateString,
  type ToeflMockQuestion,
  type ToeflMockScoreSummary,
} from '@/types/database';

interface ToeflMiniMockProps {
  timedMode: boolean;
  onSaveVocab: (vocab: ToeflVocabSave, unit: string) => Promise<boolean>;
}

interface AnswerRecord {
  section: string;
  skillTag: string;
  isCorrect: boolean;
}

const SECTION_BADGE: Record<string, string> = {
  structure: '📐 Structure',
  error: '🔍 Error [A-D]',
  vocab: '📖 Academic Vocab',
  reading: '📄 Short Reading',
};

export function ToeflMiniMock({ timedMode, onSaveVocab }: ToeflMiniMockProps) {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mockTitle, setMockTitle] = useState('');
  const [runId, setRunId] = useState(0);
  const [questions, setQuestions] = useState<ToeflMockQuestion[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [summary, setSummary] = useState<ToeflMockScoreSummary | null>(null);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());
  const elapsedRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const startMock = async () => {
    setLoading(true);
    setSummary(null);
    setQuestions([]);
    setQIdx(0);
    setPicked(null);
    setRecords([]);
    setSavedWords(new Set());
    elapsedRef.current = 0;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/toefl/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate' }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions) || !data.questions.length) {
        toast(data.error || 'Gagal menyiapkan Mini Mock TOEFL.');
        return;
      }
      setMockTitle(data.mockTitle || `Adaptive Mini TOEFL ${profile.toefl_track} Mock`);
      setQuestions(data.questions as ToeflMockQuestion[]);
      setRunId((r) => r + 1);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast('Gagal menghubungi server.');
    } finally {
      setLoading(false);
    }
  };

  const finishMock = async (finalRecords: AnswerRecord[]) => {
    setSaving(true);
    playSoundFx('complete');
    try {
      const res = await fetch('/api/toefl/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-mock',
          mockTitle,
          records: finalRecords,
          timeSpentSeconds: elapsedRef.current,
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.summary) {
        setSummary(data.summary as ToeflMockScoreSummary);
        toast('Skor Mini Mock tersimpan ke Grafik Statistik! 📊');
      } else {
        toast(data.error || 'Gagal menyimpan hasil Mini Mock.');
      }
    } catch {
      toast('Gagal menyimpan hasil Mini Mock.');
    } finally {
      setSaving(false);
    }
  };

  const activeQ = questions[qIdx];

  return (
    <div className="space-y-4">
      {/* Intro / Start Card */}
      {!loading && questions.length === 0 && !summary && (
        <div className="duo-card p-6 text-center space-y-4">
          <div className="text-4xl">⚡</div>
          <h2 className="text-xl font-black text-duo-text">
            Adaptive Mini TOEFL {profile.toefl_track} Mock (12 Soal · 15 Menit)
          </h2>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-duo-muted">
            Simulasi terpadu lintas <b>Structure (4)</b>, <b>Error [A-D] (4)</b>,{' '}
            <b>Academic Vocab (2)</b>, dan <b>Short Reading (2)</b> dalam 1 paket
            adaptif yang diprioritaskan pada pola kelemahanmu. Hasil langsung
            dikonversi ke estimasi skor{' '}
            <b>{profile.toefl_track === 'IBT' ? '0–120 iBT' : '310–677 ITP'}</b> +
            deteksi 3 sub-skill terlemah!
          </p>
          <button
            type="button"
            onClick={() => void startMock()}
            className="duo-btn duo-btn-primary sm:min-w-[260px]"
          >
            <Sparkles className="h-4 w-4" />
            Mulai Mini Mock ({profile.toefl_track})
          </button>
        </div>
      )}

      {/* Loading */}
      {(loading || saving) && (
        <div className="duo-card p-10 text-center">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
          <p className="text-sm font-bold text-duo-muted">
            {loading
              ? 'Menyusun 12 soal Mini Mock adaptif dari kelemahanmu (1 AI call)...'
              : 'Menghitung estimasi skor & menyimpan ke Statistik...'}
          </p>
        </div>
      )}

      {/* Active Mock Runner */}
      {!loading && !saving && !summary && activeQ && (
        <div className="duo-card space-y-4 p-5 sm:p-6 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <span className="rounded-md bg-duo-blue/15 px-2.5 py-1 text-duo-blue">
                {SECTION_BADGE[activeQ.section] || activeQ.section}
              </span>
              {activeQ.skillTag && (
                <span className="rounded-md border border-duo-line bg-duo-bg px-2 py-0.5 text-duo-muted">
                  {activeQ.skillTag}
                </span>
              )}
              <span className="text-duo-muted">
                Soal {qIdx + 1} / {questions.length}
              </span>
            </div>

            {timedMode && (
              <ExamCountdownTimer
                key={`${mockTitle}-${runId}`}
                totalSeconds={900}
                running={true}
                onTickElapsed={(sec) => {
                  elapsedRef.current = sec;
                }}
                onExpire={() =>
                  toast('⏰ Waktu 15 menit habis! Selesaikan soal terakhir.')
                }
              />
            )}
          </div>

          <div className="h-2.5 overflow-hidden rounded-full bg-duo-line">
            <div
              className="h-full rounded-full bg-duo-green transition-all duration-300"
              style={{
                width: `${Math.round(((qIdx + 1) / questions.length) * 100)}%`,
              }}
            />
          </div>

          {activeQ.passageSnippet && (
            <div className="rounded-xl border border-duo-blue/30 bg-duo-bg p-4 text-sm leading-relaxed text-duo-text/95">
              {activeQ.passageSnippet}
            </div>
          )}

          <div className="text-lg font-bold leading-relaxed text-duo-text">
            <FormattedToeflPrompt text={activeQ.question} />
          </div>

          <div className="space-y-2.5">
            {activeQ.options.map((opt, idx) => {
              const answered = picked !== null;
              const isRight = answered && isAnswerMatch(opt, activeQ.answer);
              const isWrong = answered && picked === idx && !isRight;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answered}
                  onClick={() => {
                    setPicked(idx);
                    const ok = isAnswerMatch(opt, activeQ.answer);
                    playSoundFx(ok ? 'correct' : 'wrong');
                    setRecords((prev) => [
                      ...prev,
                      {
                        section: activeQ.section,
                        skillTag: activeQ.skillTag || activeQ.section,
                        isCorrect: ok,
                      },
                    ]);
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
                  isAnswerMatch(activeQ.options[picked], activeQ.answer)
                    ? 'duo-feedback-ok'
                    : 'duo-feedback-bad'
                }`}
              >
                <div className="text-base font-black">
                  {isAnswerMatch(activeQ.options[picked], activeQ.answer)
                    ? '✅ Benar!'
                    : `❌ Kurang Tepat (Jawaban: ${activeQ.answer})`}
                </div>
                <p className="mt-1 text-sm">
                  ⚡ <b className="text-duo-yellow">Trik 5 Detik:</b>{' '}
                  {activeQ.trick}
                </p>

                {activeQ.vocabToSave?.word && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-duo-line/70 pt-3 text-xs">
                    <div>
                      📌 <b>{activeQ.vocabToSave.word}</b>{' '}
                      {activeQ.vocabToSave.ipa && (
                        <span className="font-mono text-duo-blue">
                          {activeQ.vocabToSave.ipa}
                        </span>
                      )}{' '}
                      = {activeQ.vocabToSave.meaning}
                    </div>
                    <button
                      type="button"
                      disabled={savedWords.has(activeQ.vocabToSave.word)}
                      onClick={async () => {
                        const ok = await onSaveVocab(
                          {
                            ...activeQ.vocabToSave!,
                            sourceModule:
                              profile.toefl_track === 'IBT'
                                ? 'mock_ibt'
                                : 'mock_itp',
                            grammarTag: activeQ.skillTag,
                          },
                          'TOEFL Mini Mock'
                        );
                        if (ok) {
                          setSavedWords((p) =>
                            new Set(p).add(activeQ.vocabToSave!.word)
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 font-extrabold text-duo-green"
                    >
                      {savedWords.has(activeQ.vocabToSave.word) ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Tersimpan
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" /> Simpan ke SM-2
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = qIdx + 1;
                  if (next < questions.length) {
                    setQIdx(next);
                    setPicked(null);
                  } else {
                    void finishMock(records);
                  }
                }}
                className="duo-btn duo-btn-primary w-full"
              >
                {qIdx + 1 < questions.length
                  ? 'Soal Berikutnya →'
                  : 'Lihat Estimasi Skor & Analisis Kelemahan 🏆'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mock Result Report */}
      {summary && (
        <div className="duo-card space-y-5 p-6 animate-fade-in">
          <div className="text-center">
            <Trophy className="mx-auto h-12 w-12 text-duo-yellow" />
            <div className="mt-2 text-xs font-extrabold text-duo-blue uppercase">
              Hasil Adaptive Mini Mock
            </div>
            <h2 className="mt-1 text-3xl font-black text-duo-green">
              {summary.scoreScaleLabel}
            </h2>
            <p className="mt-1 text-sm text-duo-muted">
              Benar <b>{summary.totalCorrect}</b> dari{' '}
              <b>{summary.totalQuestions}</b> soal ({summary.overallPercent}%)
            </p>
          </div>

          {/* Section Breakdown */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {summary.sectionScores.map((s) => (
              <div
                key={s.section}
                className="rounded-xl border border-duo-line bg-duo-bg p-3 text-center"
              >
                <div className="text-[11px] font-bold text-duo-muted">
                  {SECTION_BADGE[s.section] || s.section}
                </div>
                <div className="mt-1 text-lg font-black text-duo-text">
                  {s.correct}/{s.total}
                </div>
                <div className="text-xs font-extrabold text-duo-blue">
                  {s.percent}%
                </div>
              </div>
            ))}
          </div>

          {/* Top 3 Weakest Sub-Skills */}
          {summary.weakestSkills.length > 0 && (
            <div className="rounded-2xl border border-duo-yellow/40 bg-duo-yellow/[0.07] p-4 space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-duo-yellow">
                <AlertTriangle className="h-4 w-4" />
                Top 3 Sub-Skill Terlemah Minggu Ini
              </h3>
              <div className="space-y-1.5">
                {summary.weakestSkills.map((w) => (
                  <div
                    key={w.skillTag}
                    className="flex items-center justify-between rounded-xl bg-duo-bg px-3 py-2 text-xs"
                  >
                    <span className="font-extrabold text-duo-text">
                      {w.skillTag}
                    </span>
                    <span className="font-bold text-duo-red">
                      Salah {w.missed}/{w.total} ({w.accuracy}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-duo-line bg-duo-card-sub p-4 text-sm leading-relaxed text-duo-text">
            💡 <b>Rekomendasi Aksi:</b> {summary.nextActionTip}
          </div>

          <button
            type="button"
            onClick={() => void startMock()}
            className="duo-btn duo-btn-primary w-full"
          >
            <Sparkles className="h-4 w-4" />
            Kerjakan Mini Mock Baru
          </button>
        </div>
      )}
    </div>
  );
}
