'use client';

import React from 'react';
import { Volume2 } from 'lucide-react';
import { speakBrowser } from '@/lib/audio-fx';
import { formatDaysLabel, type ReviewQuestion } from '@/types/database';

interface FeedbackBoxProps {
  question: ReviewQuestion;
  isCorrect: boolean;
  message: string;
  targetLang: string;
  usedWordBankHelp?: boolean;
  onGrade: (grade: 0 | 1 | 3 | 4 | 5) => void;
}

export function FeedbackBox({
  question,
  isCorrect,
  message,
  targetLang,
  usedWordBankHelp = false,
  onGrade,
}: FeedbackBoxProps) {
  return (
    <div className="mt-4 space-y-3 animate-fade-in">
      <div
        className={`duo-feedback-box ${
          isCorrect ? 'duo-feedback-ok' : 'duo-feedback-bad'
        }`}
      >
        <h3 className="mb-1.5 text-lg font-black sm:text-xl">
          {isCorrect ? '✅ Mantap!' : '❌ Belum tepat'}
        </h3>

        <p className="whitespace-pre-line font-medium text-duo-text">
          {message}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-duo-line/70 pt-3">
          <b className="text-duo-text">{question.word}</b>
          {question.ipa_phonetics && (
            <span className="rounded-md bg-duo-bg/80 px-2 py-0.5 font-mono text-sm text-duo-blue">
              {question.ipa_phonetics}
            </span>
          )}
          <button
            type="button"
            onClick={() => speakBrowser(question.word, targetLang)}
            className="inline-flex items-center gap-1 rounded-lg bg-duo-blue px-2 py-1 text-xs font-extrabold text-white active:scale-95"
            title="Dengar pelafalan"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
          <span className="text-duo-text">= {question.meaning}</span>
          {question.notes && (
            <span className="rounded-md border border-duo-yellow/35 bg-duo-yellow/10 px-2 py-0.5 text-xs font-bold text-duo-yellow">
              {question.notes}
            </span>
          )}
        </div>

        {question.example && (
          <div className="mt-2.5 text-sm italic text-duo-text/90 sm:text-base">
            “{question.example}”
            {question.exampleTr && (
              <div className="mt-0.5 not-italic text-duo-muted">
                {question.exampleTr}
              </div>
            )}
          </div>
        )}

        {question.explanation && (
          <div className="mt-2.5 text-sm text-duo-muted sm:text-base">
            💡 <span className="text-duo-text/95">{question.explanation}</span>
          </div>
        )}
      </div>

      {question.retry ? (
        <button
          type="button"
          onClick={() => onGrade(0)}
          className="duo-btn duo-btn-blue w-full"
        >
          Lanjutkan ➡️ <kbd className="hidden rounded bg-black/25 px-1.5 py-0.5 text-[10px] sm:inline-block">Enter</kbd>
        </button>
      ) : isCorrect && usedWordBankHelp ? (
        <div className="space-y-2">
          <div className="rounded-xl border border-duo-yellow/35 bg-duo-yellow/10 px-3.5 py-2 text-xs text-duo-yellow">
            Benar dengan bantuan susun kata — level dipertahankan dulu biar makin mantap!
          </div>
          <button
            type="button"
            onClick={() => onGrade(3)}
            className="duo-btn duo-btn-primary w-full"
          >
            Lanjutkan <kbd className="hidden rounded bg-black/25 px-1.5 py-0.5 text-[10px] sm:inline-block">Enter</kbd>
          </button>
        </div>
      ) : isCorrect ? (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onGrade(3)}
            className="duo-btn duo-btn-yellow flex-col py-2.5"
          >
            <span className="flex items-center gap-1">Susah <kbd className="hidden rounded bg-black/20 px-1 text-[10px] sm:inline-block">1</kbd></span>
            <span className="text-[11px] font-semibold normal-case opacity-90">
              {formatDaysLabel(question.preview[3])}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onGrade(4)}
            className="duo-btn duo-btn-blue flex-col py-2.5"
          >
            <span className="flex items-center gap-1">Oke <kbd className="hidden rounded bg-black/25 px-1 text-[10px] sm:inline-block">2</kbd></span>
            <span className="text-[11px] font-semibold normal-case opacity-90">
              {formatDaysLabel(question.preview[4])}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onGrade(5)}
            className="duo-btn duo-btn-primary flex-col py-2.5"
          >
            <span className="flex items-center gap-1">Gampang <kbd className="hidden rounded bg-black/25 px-1 text-[10px] sm:inline-block">3</kbd></span>
            <span className="text-[11px] font-semibold normal-case opacity-90">
              {formatDaysLabel(question.preview[5])}
            </span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onGrade(1)}
          className="duo-btn duo-btn-red flex-col py-2.5 w-full"
        >
          <span className="flex items-center gap-1">Lanjut <kbd className="hidden rounded bg-black/25 px-1.5 text-[10px] sm:inline-block">Enter</kbd></span>
          <span className="text-[11px] font-semibold normal-case opacity-90">
            Kata ini akan diulang di akhir sesi &amp; dijadwalkan besok
          </span>
        </button>
      )}
    </div>
  );
}
