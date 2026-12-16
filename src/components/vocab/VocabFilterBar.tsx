'use client';

import React from 'react';
import { Search } from 'lucide-react';

export type VocabStatusFilter =
  | 'all'
  | 'new'
  | 'learning'
  | 'struggling'
  | 'due'
  | 'mature'
  | 'today'
  | 'week';

export type VocabSourceFilter = 'all' | 'mistakes' | 'starter' | 'manual';

const STATUS_FILTERS: Array<{ key: VocabStatusFilter; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'due', label: 'Perlu Review' },
  { key: 'struggling', label: 'Sering Salah' },
  { key: 'new', label: 'Baru' },
  { key: 'learning', label: 'Belajar' },
  { key: 'mature', label: 'Hafal Kuat' },
  { key: 'today', label: 'Hari ini' },
  { key: 'week', label: '7 Hari' },
];

const SOURCE_FILTERS: Array<{ key: VocabSourceFilter; label: string }> = [
  { key: 'all', label: 'Semua Sumber' },
  { key: 'mistakes', label: 'Kesalahan' },
  { key: 'starter', label: 'Starter Deck' },
  { key: 'manual', label: 'Manual / Kelas' },
];

interface VocabFilterBarProps {
  search: string;
  onSearchChange: (v: string) => void;
  statusFilter: VocabStatusFilter;
  onStatusFilterChange: (f: VocabStatusFilter) => void;
  sourceFilter: VocabSourceFilter;
  onSourceFilterChange: (s: VocabSourceFilter) => void;
  filteredCount: number;
  totalCount: number;
}

export function VocabFilterBar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  filteredCount,
  totalCount,
}: VocabFilterBarProps) {
  return (
    <div className="mt-4 space-y-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-duo-muted" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Cari kata, kalimat, arti, atau topik..."
          className="duo-input pl-10"
        />
      </div>

      {/* SM-2 Status Filter Chips */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => onStatusFilterChange(f.key)}
            className={`shrink-0 rounded-[2px] border px-2.5 py-1 text-xs font-semibold transition active:scale-[0.98] ${
              statusFilter === f.key
                ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                : 'border-duo-line bg-duo-bg text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Source Module Filter + Count */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {SOURCE_FILTERS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => onSourceFilterChange(s.key)}
              className={`shrink-0 rounded-[2px] border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98] ${
                sourceFilter === s.key
                  ? 'border-duo-blue/60 bg-duo-blue/15 text-duo-blue'
                  : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="font-mono text-xs font-medium text-duo-muted tabular-nums">
          {filteredCount} / {totalCount} kartu
        </span>
      </div>
    </div>
  );
}
