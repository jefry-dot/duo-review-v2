'use client';

import React, { useState } from 'react';
import { BookmarkPlus, Check } from 'lucide-react';
import { FormattedToeflPrompt } from '@/lib/format-prompt';
import { isAnswerMatch } from '@/lib/answer-matcher';
import { playSoundFx } from '@/lib/audio-fx';

export interface ToeflVocabSave {
  word: string;
  ipa?: string;
  meaning: string;
  example?: string;
  exampleTranslation?: string;
  notes?: string;
  sourceModule?: string;
  grammarTag?: string;
}

export interface ToeflQuestionItem {
  type: string;
  skillTag?: string;
  question: string;
  options: string[];
  answer: string;
  trick: string;
  vocabToSave?: ToeflVocabSave | null;
}

interface ReadingSplitViewProps {
  passageTitle: string;
  topicTag: string;
  paragraphs: string[];
  questions: ToeflQuestionItem[];
  onSaveVocab: (vocab: ToeflVocabSave, unit: string) => Promise<boolean>;
  onFinish: (correctCount: number, totalQuestions: number) => void;
}

export function ReadingSplitView({
  passageTitle,
  topicTag,
  paragraphs,
  questions,
  onSaveVocab,
  onFinish,
}: ReadingSplitViewProps) {
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());
  const [savingWord, setSavingWord] = useState(false);

  const q = questions[qIdx];
  if (!q) return null;

  const answered = picked !== null;
  const isOk = answered && isAnswerMatch(q.options[picked], q.answer);

  const handleSave = async () => {
    if (!q.vocabToSave?.word) return;
    setSavingWord(true);
    const ok = await onSaveVocab(
      q.vocabToSave,
      `TOEFL Reading • ${topicTag || passageTitle}`
    );
    if (ok) {
      setSavedWords((prev) => new Set(prev).add(q.vocabToSave!.word));
    }
    setSavingWord(false);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT PANEL: Academic Passage (Split-Screen on Desktop) */}
      <div className="duo-card p-5 lg:col-span-6 lg:max-h-[75dvh] lg:overflow-y-auto">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-duo-line pb-3">
          <div>
            <span className="rounded-md bg-duo-blue/15 px-2 py-0.5 text-[11px] font-black text-duo-blue uppercase">
              📄 Academic Reading Passage
            </span>
            <h2 className="mt-1.5 text-lg font-black text-duo-text">
              {passageTitle}
            </h2>
          </div>
          {topicTag && (
            <span className="rounded-full border border-duo-line bg-duo-bg px-2.5 py-0.5 text-xs font-bold text-duo-muted">
              {topicTag}
            </span>
          )}
        </div>

        <div className="space-y-4 text-[15.5px] leading-[1.78] text-duo-text/95">
          {paragraphs.map((p, i) => (
            <div key={i} className="whitespace-pre-line">
              <FormattedToeflPrompt text={p} />
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT PANEL: Questions & Explanations */}
      <div className="duo-card flex flex-col justify-between p-5 lg:col-span-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="rounded-full border border-duo-yellow/45 bg-duo-yellow/12 px-3 py-1 text-xs font-extrabold text-duo-yellow">
              {q.skillTag || 'Reading Comprehension'}
            </span>
            <span className="text-xs font-extrabold text-duo-muted">
              Soal {qIdx + 1} / {questions.length}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-duo-blue/35 border-l-4 border-l-duo-blue bg-duo-blue/[0.08] p-4 text-base font-bold text-duo-text">
            <FormattedToeflPrompt text={q.question} />
          </div>

          <div className="space-y-2.5">
            {q.options.map((opt, idx) => {
              const isRight = answered && isAnswerMatch(opt, q.answer);
              const isWrong = answered && picked === idx && !isRight;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answered}
                  onClick={() => {
                    setPicked(idx);
                    const ok = isAnswerMatch(opt, q.answer);
                    if (ok) {
                      setCorrectCount((c) => c + 1);
                    } else if (q.skillTag) {
                      void fetch('/api/error-patterns', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          grammarTag: q.skillTag,
                          sourceModule: 'toefl_reading',
                          example: q.question.slice(0, 140),
                        }),
                      }).catch(() => undefined);
                    }
                    playSoundFx(ok ? 'correct' : 'wrong');
                  }}
                  className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-sm font-bold transition sm:text-base ${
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
                  isOk ? 'duo-feedback-ok' : 'duo-feedback-bad'
                }`}
              >
                <h3 className="mb-1.5 text-lg font-black">
                  {isOk
                    ? '✅ Tepat Sekali!'
                    : `❌ Kurang Tepat (Jawaban: ${q.answer})`}
                </h3>
                <p className="text-duo-text">
                  ⚡ <b className="text-duo-yellow">Pembahasan:</b> {q.trick}
                </p>

                {q.vocabToSave?.word && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-duo-line/70 pt-3 text-sm">
                    <div>
                      📌 <b>{q.vocabToSave.word}</b>{' '}
                      {q.vocabToSave.ipa && (
                        <span className="font-mono text-xs text-duo-blue">
                          {q.vocabToSave.ipa}
                        </span>
                      )}{' '}
                      = {q.vocabToSave.meaning}
                    </div>
                    <button
                      type="button"
                      disabled={
                        savingWord || savedWords.has(q.vocabToSave.word)
                      }
                      onClick={handleSave}
                      className="inline-flex items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                    >
                      {savedWords.has(q.vocabToSave.word) ? (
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
                  if (qIdx + 1 < questions.length) {
                    setQIdx((i) => i + 1);
                    setPicked(null);
                  } else {
                    onFinish(correctCount, questions.length);
                  }
                }}
                className="duo-btn duo-btn-primary w-full"
              >
                {qIdx + 1 < questions.length
                  ? 'Soal Berikutnya ➡️'
                  : 'Selesai & Simpan Skor Reading 🏆'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
