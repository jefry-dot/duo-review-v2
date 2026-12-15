'use client';

import React, { useState } from 'react';
import { Calendar, ChevronRight } from 'lucide-react';
import type { DuolingoLog } from '@/types/database';

export interface DuolingoJournalStripProps {
  logs: DuolingoLog[];
  loading?: boolean;
  onSelectLog: (logId: string) => void;
}

const ID_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatShortDate(ymd: string): string {
  const parts = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1) {
    return `${parts[2]} ${ID_SHORT_MONTHS[parts[1] - 1]}`;
  }
  return String(ymd || '').slice(5, 10);
}

function getWordPillLabel(log: DuolingoLog): string {
  const savedCount = Number(log.words_saved_count) || 0;
  const totalRefs = Array.isArray(log.saved_words_json)
    ? log.saved_words_json.length
    : 0;
  if (savedCount > 0) return `${savedCount} kata`;
  if (totalRefs > 0) return `${totalRefs} diulang`;
  return 'Catatan';
}

export function DuolingoJournalStrip({
  logs,
  loading = false,
  onSelectLog,
}: DuolingoJournalStripProps) {
  const [showAll, setShowAll] = useState(false);

  if (!loading && logs.length === 0) {
    return null;
  }

  const visibleLogs = showAll ? logs : logs.slice(0, 3);

  return (
    <section className="space-y-2 pt-1">
      <div className="flex items-center justify-between px-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-duo-muted uppercase">
          <Calendar className="h-3.5 w-3.5" />
          <span>Jurnal Duolingo Terakhir</span>
        </div>

        {logs.length > 3 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="text-[11px] font-semibold text-duo-blue hover:underline"
          >
            {showAll ? 'Ringkas' : `Lihat semua riwayat (${logs.length})`}
          </button>
        )}
      </div>

      {loading && logs.length === 0 ? (
        <div className="space-y-2">
          <div className="h-11 animate-pulse rounded-xl border border-duo-line bg-duo-card" />
          <div className="h-11 animate-pulse rounded-xl border border-duo-line bg-duo-card" />
        </div>
      ) : (
        <div className="space-y-1.5">
          {visibleLogs.map((log) => {
            const mistakeCount = Array.isArray(log.mistakes_json)
              ? log.mistakes_json.length
              : 0;

            return (
              <button
                key={log.id}
                type="button"
                onClick={() => onSelectLog(log.id)}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-duo-line bg-duo-card px-3.5 py-2.5 text-left transition hover:border-duo-blue/50 hover:bg-duo-card-sub"
              >
                <div className="flex min-w-0 items-center gap-2 text-xs">
                  <span className="shrink-0 font-semibold text-duo-muted tabular-nums">
                    {formatShortDate(log.log_date)}
                  </span>
                  <span className="text-duo-line">·</span>
                  <span className="truncate font-semibold text-duo-text">
                    {log.summary_title}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-md border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[10px] font-semibold text-duo-muted">
                    {getWordPillLabel(log)}
                  </span>
                  {mistakeCount > 0 && (
                    <span className="rounded-md border border-duo-red/30 bg-duo-red/12 px-2 py-0.5 text-[10px] font-semibold text-duo-red">
                      {mistakeCount} salah
                    </span>
                  )}
                  <ChevronRight className="h-3.5 w-3.5 text-duo-muted" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
