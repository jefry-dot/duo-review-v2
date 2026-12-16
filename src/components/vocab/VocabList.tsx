'use client';

import React from 'react';
import Link from 'next/link';
import { Pencil, Trash2, Volume2 } from 'lucide-react';
import { speakBrowser } from '@/lib/audio-fx';
import {
  isSentenceCard,
  todayDateString,
  type VocabCard,
} from '@/types/database';

export type VocabKindTab = 'words' | 'sentences' | 'all';

interface VocabListProps {
  words: VocabCard[];
  targetLang: string;
  loading: boolean;
  hasAnyWords: boolean;
  activeTab?: VocabKindTab;
  advancedMode?: boolean;
  onEdit: (card: VocabCard) => void;
  onDelete: (card: VocabCard) => void;
}

function renderDueBadge(dueDate: string | null | undefined) {
  if (!dueDate) {
    return <span className="font-semibold text-duo-yellow">siap diulang</span>;
  }
  const today = todayDateString();
  const diff = Math.round(
    (new Date(`${dueDate.slice(0, 10)}T00:00:00`).getTime() -
      new Date(`${today}T00:00:00`).getTime()) /
      86400000
  );
  if (Number.isNaN(diff) || diff <= 0) {
    return <span className="font-semibold text-duo-yellow">siap diulang</span>;
  }
  if (diff === 1) return <span>besok</span>;
  return <span>{diff} hari lagi</span>;
}

function getStatusBadge(w: VocabCard) {
  if ((w.lapses || 0) >= 2) {
    return {
      label: `Salah ${w.lapses}x`,
      cls: 'border-duo-red/35 bg-duo-red/10 text-duo-red',
    };
  }
  if ((w.interval_days || 0) >= 21) {
    return {
      label: 'Hafal Kuat',
      cls: 'border-duo-green/35 bg-duo-green/10 text-duo-green',
    };
  }
  if ((w.total_reviews || 0) === 0) {
    return {
      label: 'Baru',
      cls: 'border-duo-blue/35 bg-duo-blue/10 text-duo-blue',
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
  activeTab = 'all',
  advancedMode = false,
  onEdit,
  onDelete,
}: VocabListProps) {
  if (loading) {
    return (
      <div className="duo-card p-8 text-center">
        <div className="mx-auto mb-2 h-7 w-7 animate-spin rounded-full border-2 border-duo-line border-t-duo-green" />
        <p className="text-xs font-medium text-duo-muted">Memuat kosakata...</p>
      </div>
    );
  }

  if (words.length === 0) {
    if (activeTab === 'sentences') {
      return (
        <div className="duo-card p-8 text-center text-sm text-duo-muted">
          <p>
            {hasAnyWords
              ? 'Belum ada kalimat yang cocok di tab ini. Simpan kalimat dari tab Terjemah atau Dialog AI!'
              : `Belum ada kalimat tersimpan untuk ${targetLang}.`}
          </p>
          <Link
            href="/translate"
            className="duo-btn duo-btn-secondary mt-4 inline-flex text-xs"
          >
            Buka Tab Terjemah &amp; Dialog
          </Link>
        </div>
      );
    }

    if (activeTab === 'words') {
      return (
        <div className="duo-card p-8 text-center text-sm text-duo-muted">
          {hasAnyWords
            ? 'Tidak ada kata atau frasa yang cocok dengan filter atau pencarianmu.'
            : `Belum ada kata untuk ${targetLang}. Setor SS Duolingo atau klik "Ketik Manual" di atas!`}
        </div>
      );
    }

    return (
      <div className="duo-card p-8 text-center text-sm text-duo-muted">
        {hasAnyWords
          ? 'Tidak ada kosakata yang cocok dengan filter atau pencarianmu.'
          : `Belum ada kata untuk ${targetLang}. Klik "Ketik Manual" atau "Setor SS / PDF"!`}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {words.map((w) => {
        const badge = getStatusBadge(w);
        const isSentence = isSentenceCard(w);
        const cleanExample = String(w.example || '').trim();
        const showExample =
          cleanExample.length > 0 &&
          cleanExample.toLowerCase() !== String(w.word || '').trim().toLowerCase();

        if (isSentence) {
          return (
            <div
              key={w.id}
              className="duo-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-start"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeTab === 'all' && (
                    <span className="rounded-md border border-duo-blue/35 bg-duo-blue/10 px-1.5 py-0.5 text-[10px] font-semibold text-duo-blue">
                      Kalimat
                    </span>
                  )}
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                  {w.grammar_tag && (
                    <span className="rounded-md border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[10px] font-medium text-duo-muted">
                      {w.grammar_tag}
                    </span>
                  )}
                </div>

                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => speakBrowser(w.word, targetLang)}
                    className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-duo-line bg-duo-card-sub text-duo-blue transition hover:border-duo-blue/60"
                    title="Dengar kalimat"
                    aria-label="Dengar kalimat"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold leading-snug text-duo-text">
                      {w.word}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-duo-muted">
                      {w.meaning}
                    </p>
                  </div>
                </div>

                {showExample && (
                  <div className="pl-9 text-xs italic text-duo-muted">
                    Variasi: “{cleanExample}”
                    {w.example_translation ? ` — ${w.example_translation}` : ''}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pl-9 pt-0.5 text-[11px] text-duo-muted">
                  {w.unit && (
                    <span className="rounded bg-duo-bg px-1.5 py-0.5 font-medium">
                      {w.unit}
                    </span>
                  )}
                  <span>Ulang: {renderDueBadge(w.due_date)}</span>
                  {advancedMode && (
                    <span>· EF {Number(w.ef || 2.5).toFixed(2)}</span>
                  )}
                  {w.notes && <span className="truncate">· {w.notes}</span>}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => onEdit(w)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line bg-duo-bg text-duo-muted hover:border-duo-blue hover:text-duo-blue"
                  title="Edit kalimat"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(w)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line bg-duo-bg text-duo-muted hover:border-duo-red hover:text-duo-red"
                  title="Hapus kalimat"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        }

        // Compact Word & Short Phrase Card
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
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-duo-line bg-duo-card-sub text-duo-blue transition hover:border-duo-blue/60"
                  title="Dengar pelafalan"
                  aria-label="Dengar pelafalan"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <span className="text-[15px] font-bold text-duo-text">
                  {w.word}
                </span>
                {w.ipa_phonetics && (
                  <span className="rounded bg-duo-bg px-1.5 py-0.5 font-mono text-[11px] text-duo-blue">
                    {w.ipa_phonetics}
                  </span>
                )}
                {activeTab === 'all' && (
                  <span className="rounded-md border border-duo-green/30 bg-duo-green/10 px-1.5 py-0.5 text-[10px] font-semibold text-duo-green">
                    Kata
                  </span>
                )}
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                >
                  {badge.label}
                </span>
                {w.grammar_tag && (
                  <span className="rounded-md border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[10px] font-medium text-duo-muted">
                    {w.grammar_tag}
                  </span>
                )}
              </div>

              <div className="text-sm font-medium text-duo-text/90">
                {w.meaning}
              </div>

              {showExample && (
                <div className="text-xs italic text-duo-muted">
                  “{cleanExample}”
                  {w.example_translation ? ` — ${w.example_translation}` : ''}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-duo-muted">
                {w.unit && (
                  <span className="rounded bg-duo-bg px-1.5 py-0.5 font-medium">
                    {w.unit}
                  </span>
                )}
                <span>Ulang: {renderDueBadge(w.due_date)}</span>
                {advancedMode && (
                  <span>· EF {Number(w.ef || 2.5).toFixed(2)}</span>
                )}
                {w.notes && <span className="truncate">· {w.notes}</span>}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
              <button
                type="button"
                onClick={() => onEdit(w)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line bg-duo-bg text-duo-muted hover:border-duo-blue hover:text-duo-blue"
                title="Edit kata"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(w)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-duo-line bg-duo-bg text-duo-muted hover:border-duo-red hover:text-duo-red"
                title="Hapus kata"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
