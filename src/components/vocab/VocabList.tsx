'use client';

import React from 'react';
import { Pencil, Trash2, Volume2 } from 'lucide-react';
import { speakBrowser } from '@/lib/audio-fx';
import { todayDateString, type VocabCard } from '@/types/database';

interface VocabListProps {
  words: VocabCard[];
  targetLang: string;
  loading: boolean;
  hasAnyWords: boolean;
  onEdit: (card: VocabCard) => void;
  onDelete: (card: VocabCard) => void;
}

function renderDueBadge(dueDate: string | null | undefined) {
  if (!dueDate) return <span className="font-extrabold text-duo-yellow">jatuh tempo</span>;
  const today = todayDateString();
  const diff = Math.round(
    (new Date(`${dueDate.slice(0, 10)}T00:00:00`).getTime() -
      new Date(`${today}T00:00:00`).getTime()) /
      86400000
  );
  if (Number.isNaN(diff) || diff <= 0) {
    return <span className="font-extrabold text-duo-yellow">jatuh tempo</span>;
  }
  if (diff === 1) return <span>besok</span>;
  return <span>{diff} hari lagi</span>;
}

function getSm2StatusBadge(w: VocabCard) {
  if ((w.lapses || 0) >= 2) {
    return {
      label: `Salah ${w.lapses}x`,
      cls: 'border-duo-red/40 bg-duo-red/12 text-duo-red',
    };
  }
  if ((w.interval_days || 0) >= 21) {
    return {
      label: 'Hafal Kuat',
      cls: 'border-duo-green/40 bg-duo-green/12 text-duo-green',
    };
  }
  if ((w.total_reviews || 0) === 0) {
    return {
      label: 'Baru',
      cls: 'border-duo-blue/40 bg-duo-blue/12 text-duo-blue',
    };
  }
  return {
    label: `Belajar (${w.interval_days}h)`,
    cls: 'border-duo-line bg-duo-card-sub text-duo-muted',
  };
}

export function VocabList({
  words,
  targetLang,
  loading,
  hasAnyWords,
  onEdit,
  onDelete,
}: VocabListProps) {
  if (loading) {
    return (
      <div className="duo-card p-8 text-center">
        <div className="mx-auto mb-2 h-7 w-7 animate-spin rounded-full border-4 border-duo-line border-t-duo-blue" />
        <p className="text-xs font-bold text-duo-muted">Memuat kosakata...</p>
      </div>
    );
  }

  if (words.length === 0) {
    return (
      <div className="duo-card p-8 text-center text-sm text-duo-muted">
        {hasAnyWords
          ? 'Tidak ada kosakata yang cocok dengan filter atau pencarianmu.'
          : `Belum ada kata untuk ${targetLang}. Klik "Tambah Kata", pasang Starter Deck, atau "Import CSV V1"!`}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {words.map((w) => {
        const badge = getSm2StatusBadge(w);
        return (
          <div
            key={w.id}
            className="duo-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => speakBrowser(w.word, targetLang)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-duo-blue text-white active:scale-95"
                  title="Dengar pelafalan"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <span className="text-base font-black text-duo-text">
                  {w.word}
                </span>
                {w.ipa_phonetics && (
                  <span className="rounded bg-duo-bg px-1.5 py-0.5 font-mono text-xs text-duo-blue">
                    {w.ipa_phonetics}
                  </span>
                )}
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${badge.cls}`}
                >
                  {badge.label}
                </span>
                {w.grammar_tag && (
                  <span className="rounded-md bg-duo-yellow/12 px-2 py-0.5 text-[10px] font-extrabold text-duo-yellow">
                    {w.grammar_tag}
                  </span>
                )}
              </div>

              <div className="text-sm font-bold text-duo-text/90">
                {w.meaning}
              </div>

              {w.example && (
                <div className="text-xs italic text-duo-muted">
                  “{w.example}”
                  {w.example_translation ? ` — ${w.example_translation}` : ''}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-duo-muted">
                {w.unit && (
                  <span className="rounded bg-duo-bg px-1.5 py-0.5 font-bold">
                    {w.unit}
                  </span>
                )}
                <span>Review: {renderDueBadge(w.due_date)}</span>
                <span>· EF {Number(w.ef || 2.5).toFixed(2)}</span>
                {w.notes && <span className="truncate">· {w.notes}</span>}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
              <button
                type="button"
                onClick={() => onEdit(w)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-duo-line bg-duo-bg text-duo-muted hover:border-duo-blue hover:text-duo-blue"
                title="Edit kartu"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(w)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-duo-line bg-duo-bg text-duo-muted hover:border-duo-red hover:text-duo-red"
                title="Hapus kartu"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
