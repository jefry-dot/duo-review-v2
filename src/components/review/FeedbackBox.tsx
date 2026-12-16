'use client';

import React from 'react';
import { SmartAudioButton } from '@/components/ui/SmartAudioButton';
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
        <h3 className="mb-1.5 text-base font-bold sm:text-lg">
          {isCorrect ? 'Mantap, benar!' : 'Belum tepat'}
        </h3>

        <p className="whitespace-pre-line font-medium text-duo-text">
          {message}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-duo-line/70 pt-3">
          <b className="text-duo-text">{question.word}</b>
          <SmartAudioButton
            text={question.word}
            targetLang={targetLang}
            size="sm"
            showSlowToggle
            title="Dengar pelafalan"
          />
          <span className="text-duo-text">= {question.meaning}</span>
          {question.notes && (
            <span className="border border-duo-yellow/35 bg-duo-yellow/10 px-2 py-0.5 text-xs font-semibold text-duo-yellow">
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
            <span className="font-semibold text-duo-blue">Catatan:</span>{' '}
            <span className="text-duo-text/95">{question.explanation}</span>
          </div>
        )}
      </div>

      {question.retry ? (
        <button
          type="button"
          onClick={() => onGrade(0)}
          className="duo-btn duo-btn-blue w-full"
        >
          Lanjutkan <kbd className="hidden rounded-[2px] bg-black/25 px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">Enter</kbd>
        </button>
      ) : isCorrect && usedWordBankHelp ? (
        <div className="space-y-2">
          <div className="border border-duo-yellow/35 bg-duo-yellow/10 px-3.5 py-2 text-xs text-duo-yellow">
            Benar dengan bantuan susun kata — level dipertahankan dulu biar makin mantap!
          </div>
          <button
            type="button"
            onClick={() => onGrade(3)}
            className="duo-btn duo-btn-primary w-full"
          >
            Lanjutkan <kbd className="hidden rounded-[2px] bg-black/15 px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">Enter</kbd>
          </button>
        </div>
      ) : isCorrect ? (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onGrade(3)}
            className="duo-btn duo-btn-yellow flex-col py-2.5"
          >
            <span className="flex items-center gap-1">Susah <kbd className="hidden rounded-[2px] bg-black/20 px-1 font-mono text-[10px] sm:inline-block">1</kbd></span>
            <span className="text-[11px] font-semibold normal-case opacity-90">
              {formatDaysLabel(question.preview[3])}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onGrade(4)}
            className="duo-btn duo-btn-blue flex-col py-2.5"
          >
            <span className="flex items-center gap-1">Oke <kbd className="hidden rounded-[2px] bg-black/25 px-1 font-mono text-[10px] sm:inline-block">2</kbd></span>
            <span className="text-[11px] font-semibold normal-case opacity-90">
              {formatDaysLabel(question.preview[4])}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onGrade(5)}
            className="duo-btn duo-btn-primary flex-col py-2.5"
          >
            <span className="flex items-center gap-1">Gampang <kbd className="hidden rounded-[2px] bg-black/15 px-1 font-mono text-[10px] sm:inline-block">3</kbd></span>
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
          <span className="flex items-center gap-1">Lanjut <kbd className="hidden rounded-[2px] bg-black/20 px-1.5 font-mono text-[10px] sm:inline-block">Enter</kbd></span>
          <span className="text-[11px] font-semibold normal-case opacity-90">
            Kata ini akan diulang di akhir sesi &amp; dijadwalkan besok
          </span>
        </button>
      )}
    </div>
  );
}
