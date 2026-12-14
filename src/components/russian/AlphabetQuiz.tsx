'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import {
  ALL_RUSSIAN_LETTERS,
  RUSSIAN_STEPS,
  type RussianLetter,
} from '@/lib/curriculum/russian-steps';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import { shuffleArray } from '@/lib/sm2';

type QuizMode = 'sound' | 'listen' | 'cursive';

interface QuizQuestion {
  target: RussianLetter;
  options: RussianLetter[];
  mode: QuizMode;
}

const QUIZ_STAGES = [
  { id: 'all', label: 'Semua 33 Huruf', letters: ALL_RUSSIAN_LETTERS },
  ...RUSSIAN_STEPS.filter((s) => s.letters.length >= 4).map((s) => ({
    id: s.id,
    label: s.num,
    letters: s.letters,
  })),
];

function createQuestion(pool: RussianLetter[]): QuizQuestion {
  const target = pool[Math.floor(Math.random() * pool.length)];
  const distractors = shuffleArray(
    ALL_RUSSIAN_LETTERS.filter((x) => x.char !== target.char)
  ).slice(0, 3);
  const modes: QuizMode[] = ['sound', 'listen', 'cursive'];
  const mode = modes[Math.floor(Math.random() * modes.length)];
  return {
    target,
    options: shuffleArray([target, ...distractors]),
    mode,
  };
}

export function AlphabetQuiz() {
  const [stageId, setStageId] = useState('all');
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [question, setQuestion] = useState<QuizQuestion>(() =>
    createQuestion(ALL_RUSSIAN_LETTERS)
  );
  const [pickedChar, setPickedChar] = useState<string | null>(null);
  const completedStagesRef = useRef<Set<string>>(new Set());

  const activeStage =
    QUIZ_STAGES.find((s) => s.id === stageId) || QUIZ_STAGES[0];

  const nextQuestion = useCallback((pool: RussianLetter[]) => {
    const q = createQuestion(pool);
    setQuestion(q);
    setPickedChar(null);
  }, []);

  useEffect(() => {
    if (question.mode === 'listen' && !pickedChar) {
      const t = window.setTimeout(
        () => speakBrowser(question.target.say, 'Russian'),
        220
      );
      return () => window.clearTimeout(t);
    }
  }, [question, pickedChar]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handlePick = (opt: RussianLetter) => {
    if (pickedChar) return;
    setPickedChar(opt.char);
    const ok = opt.char === question.target.char;
    const nextScore = ok ? score + 1 : score;
    const nextTotal = total + 1;
    setTotal(nextTotal);
    setScore(nextScore);
    playSoundFx(ok ? 'correct' : 'wrong');
    speakBrowser(question.target.say, 'Russian');

    if (
      ok &&
      nextScore >= 5 &&
      stageId !== 'all' &&
      !completedStagesRef.current.has(stageId)
    ) {
      completedStagesRef.current.add(stageId);
      fetch('/api/ai/guided-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete',
          moduleId: `${stageId}_alpha_quiz`,
          score: Math.round((nextScore / Math.max(1, nextTotal)) * 100),
        }),
      }).catch(() => {
        completedStagesRef.current.delete(stageId);
      });
    }
  };

  const answered = Boolean(pickedChar);
  const isCorrect = pickedChar === question.target.char;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full border border-duo-green/45 bg-duo-green/12 px-3 py-1 text-xs font-extrabold text-duo-green">
          Skor Benar: {score} / {total}
        </span>
        <span className="rounded-full border border-duo-line bg-duo-bg px-3 py-1 text-xs font-bold text-duo-muted">
          ⚡ 0 Kuota AI · Instan
        </span>
      </div>

      {/* Stage Filter */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {QUIZ_STAGES.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => {
              setStageId(st.id);
              setScore(0);
              setTotal(0);
              nextQuestion(st.letters);
            }}
            className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition ${
              stageId === st.id
                ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Prompt Display */}
      <div className="duo-card-sub p-6 text-center">
        {question.mode === 'sound' && (
          <>
            <div className="text-xs font-extrabold tracking-wider text-duo-muted uppercase">
              🔤 TEBAK BUNYI HURUF CYRILLIC
            </div>
            <div className="my-3 text-6xl font-black text-duo-blue">
              {question.target.char}
            </div>
            <div className="text-sm text-duo-muted">
              Bagaimana cara membaca huruf Rusia di atas?
            </div>
          </>
        )}

        {question.mode === 'listen' && (
          <>
            <div className="text-xs font-extrabold tracking-wider text-duo-muted uppercase">
              🔊 DENGAR SUARA &amp; TEBAK HURUF
            </div>
            <button
              type="button"
              onClick={() => speakBrowser(question.target.say, 'Russian')}
              className="mx-auto my-4 inline-flex h-20 w-28 items-center justify-center rounded-2xl bg-duo-blue text-white shadow-lg active:scale-95"
            >
              <Volume2 className="h-10 w-10" />
            </button>
            <div className="text-sm text-duo-muted">
              Ketuk speaker untuk mendengar ulang, lalu pilih huruf yang tepat
            </div>
          </>
        )}

        {question.mode === 'cursive' && (
          <>
            <div className="text-xs font-extrabold tracking-wider text-duo-muted uppercase">
              ✍️ KENALI HURUF SAMBUNG (KURSIF)
            </div>
            <div className="letter-cursive my-3 text-6xl text-duo-yellow">
              {question.target.char}
            </div>
            <div className="text-sm text-duo-muted">
              Huruf kursif di atas adalah huruf cetak...
            </div>
          </>
        )}
      </div>

      {/* Options */}
      <div className="space-y-2.5">
        {question.options.map((opt) => {
          const isRight = answered && opt.char === question.target.char;
          const isWrong = answered && pickedChar === opt.char && !isRight;
          return (
            <button
              key={opt.char}
              type="button"
              disabled={answered}
              onClick={() => handlePick(opt)}
              className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-base font-bold transition ${
                isRight
                  ? 'border-duo-green bg-duo-green/15 text-duo-text'
                  : isWrong
                    ? 'border-duo-red bg-duo-red/15 text-duo-text'
                    : 'border-duo-line bg-duo-bg text-duo-text hover:border-duo-blue/60'
              }`}
            >
              {question.mode === 'sound' ? (
                <>
                  <b>{opt.sound}</b> —{' '}
                  <span className="text-sm text-duo-muted">{opt.ex}</span>
                </>
              ) : (
                <>
                  <b className="text-lg">{opt.char}</b>{' '}
                  <span className="ml-2 text-sm text-duo-muted">
                    {opt.sound}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Feedback */}
      {answered && (
        <div className="space-y-3 animate-fade-in">
          <div
            className={`duo-feedback-box ${
              isCorrect ? 'duo-feedback-ok' : 'duo-feedback-bad'
            }`}
          >
            <h3 className="mb-1 text-lg font-black">
              {isCorrect ? '✅ Tepat sekali!' : '❌ Belum tepat'}
            </h3>
            <div>
              <b>{question.target.char}</b> (Kursif:{' '}
              <span className="letter-cursive text-duo-yellow">
                {question.target.char}
              </span>
              ) dibaca <b>{question.target.sound}</b>
            </div>
            <div className="mt-1.5 text-sm text-duo-muted">
              💡 {question.target.tip} • Contoh: {question.target.ex}
            </div>
          </div>

          <button
            type="button"
            onClick={() => nextQuestion(activeStage.letters)}
            className="duo-btn duo-btn-primary w-full"
          >
            Soal Berikutnya ➡️
          </button>
        </div>
      )}
    </div>
  );
}
