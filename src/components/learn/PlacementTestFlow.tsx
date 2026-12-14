'use client';

import React, { useState } from 'react';
import { Award, Compass, X } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { FormattedToeflPrompt } from '@/lib/format-prompt';
import { isAnswerMatch } from '@/lib/answer-matcher';
import { playSoundFx } from '@/lib/audio-fx';
import type { CefrLevel } from '@/types/database';

export interface PlacementQuestion {
  id: number;
  level: CefrLevel;
  category: string;
  question: string;
  options: string[];
  answer: string;
  trick: string;
}

interface PlacementResult {
  cefr: CefrLevel;
  scorePercent: number;
  estimatedItp: number;
  estimatedIbt: number;
}

interface PlacementTestFlowProps {
  onClose?: () => void;
}

export function PlacementTestFlow({ onClose }: PlacementTestFlowProps) {
  const { profile, updateProfileState } = useAppContext();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState<PlacementQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [result, setResult] = useState<PlacementResult | null>(null);

  const startTest = async () => {
    setOpen(true);
    setLoading(true);
    setResult(null);
    setIdx(0);
    setPicked(null);
    setCorrect(0);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'placement' }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions) || !data.questions.length) {
        toast(data.error || 'Gagal memuat Placement Test.');
        setOpen(false);
        return;
      }
      setQuestions(data.questions as PlacementQuestion[]);
    } catch {
      toast('Gagal memuat Placement Test.');
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const handleNext = async () => {
    const nextIdx = idx + 1;
    if (nextIdx < questions.length) {
      setIdx(nextIdx);
      setPicked(null);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'placement-save',
          correctCount: correct,
          totalQuestions: questions.length,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.cefr) {
        toast(data.error || 'Gagal menyimpan hasil Placement Test. Coba lagi.');
        return;
      }
      setResult(data as PlacementResult);
      updateProfileState({ cefr_level: data.cefr as CefrLevel });
      playSoundFx('complete');
      toast(`Level CEFR kamu diperbarui ke ${data.cefr}! 🎉`);
    } catch {
      toast('Gagal menghubungi server saat menyimpan Placement Test.');
    } finally {
      setLoading(false);
    }
  };

  const closeModal = () => {
    setOpen(false);
    onClose?.();
  };

  const currentQ = questions[idx];

  return (
    <>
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
            Level saat ini:{' '}
            <b className="text-duo-yellow">{profile.cefr_level}</b>. Tes singkat
            ini otomatis menyesuaikan tingkat kesulitan materi AI untukmu.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void startTest()}
          className="duo-btn duo-btn-blue text-xs"
        >
          🎯 Mulai Placement Test
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#080e12]/80 p-4 backdrop-blur-xs">
          <div className="duo-card max-h-[90dvh] w-full max-w-xl overflow-y-auto p-5 sm:p-6 animate-fade-in">
            <div className="mb-4 flex items-center justify-between border-b border-duo-line pb-3">
              <div className="text-sm font-black text-duo-blue">
                🧭 Adaptive English Placement Test
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup Placement Test"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line text-duo-muted hover:text-duo-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loading ? (
              <div className="py-10 text-center">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-duo-line border-t-duo-blue" />
                <p className="text-sm font-bold text-duo-muted">
                  Memproses Placement Test...
                </p>
              </div>
            ) : result ? (
              <div className="space-y-4 py-2 text-center">
                <Award className="mx-auto h-12 w-12 text-duo-yellow" />
                <h3 className="text-2xl font-black text-duo-text">
                  Level CEFR Kamu: <span className="text-duo-green">{result.cefr}</span>
                </h3>
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
                    <div className="text-lg font-black text-duo-blue">
                      {result.scorePercent}%
                    </div>
                    <div className="text-duo-muted">Akurasi</div>
                  </div>
                  <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
                    <div className="text-lg font-black text-duo-green">
                      ~{result.estimatedItp}
                    </div>
                    <div className="text-duo-muted">Est. ITP</div>
                  </div>
                  <div className="rounded-xl border border-duo-line bg-duo-bg p-3">
                    <div className="text-lg font-black text-duo-yellow">
                      ~{result.estimatedIbt}
                    </div>
                    <div className="text-duo-muted">Est. iBT</div>
                  </div>
                </div>
                <p className="text-xs text-duo-muted">
                  Profil CEFR-mu sudah diperbarui otomatis. Seluruh materi AI akan mengikuti level {result.cefr}.
                </p>
                <button
                  type="button"
                  onClick={closeModal}
                  className="duo-btn duo-btn-primary w-full"
                >
                  Selesai &amp; Mulai Belajar
                </button>
              </div>
            ) : currentQ ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-extrabold text-duo-muted">
                  <span>
                    Soal {idx + 1} / {questions.length}
                  </span>
                  <span className="rounded-md bg-duo-blue/15 px-2 py-0.5 text-duo-blue">
                    {currentQ.level} · {currentQ.category}
                  </span>
                </div>

                <div className="text-base font-bold leading-relaxed text-duo-text">
                  <FormattedToeflPrompt text={currentQ.question} />
                </div>

                <div className="space-y-2">
                  {currentQ.options.map((opt, optIdx) => {
                    const answered = picked !== null;
                    const isRight = answered && isAnswerMatch(opt, currentQ.answer);
                    const isWrong = answered && picked === optIdx && !isRight;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={answered}
                        onClick={() => {
                          setPicked(optIdx);
                          const ok = isAnswerMatch(opt, currentQ.answer);
                          if (ok) setCorrect((c) => c + 1);
                          playSoundFx(ok ? 'correct' : 'wrong');
                        }}
                        className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-sm font-bold transition ${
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
                      className={`duo-feedback-box text-sm ${
                        isAnswerMatch(currentQ.options[picked], currentQ.answer)
                          ? 'duo-feedback-ok'
                          : 'duo-feedback-bad'
                      }`}
                    >
                      <div className="font-black">
                        {isAnswerMatch(currentQ.options[picked], currentQ.answer)
                          ? '✅ Benar!'
                          : `❌ Jawaban: ${currentQ.answer}`}
                      </div>
                      <p className="mt-1 text-duo-text/90">💡 {currentQ.trick}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleNext()}
                      className="duo-btn duo-btn-primary w-full"
                    >
                      {idx + 1 < questions.length
                        ? 'Soal Berikutnya →'
                        : 'Lihat Hasil Level CEFR 🏆'}
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
