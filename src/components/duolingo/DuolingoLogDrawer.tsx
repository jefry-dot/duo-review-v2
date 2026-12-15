'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Calendar,
  FileText,
  Images,
  Mic,
  Play,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { useToast } from '@/components/providers/ToastProvider';
import { speakBrowser } from '@/lib/audio-fx';
import type { DuolingoLog } from '@/types/database';

export interface DuolingoLogDrawerProps {
  logId: string | null;
  onClose: () => void;
  onPracticeLog: (logId: string) => void;
  onDeleted?: (logId: string) => void;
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

function formatIndoLongDate(ymd: string): string {
  const parts = String(ymd || '').slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1) {
    return `${parts[2]} ${ID_SHORT_MONTHS[parts[1] - 1]} ${parts[0]}`;
  }
  return ymd;
}

function formatSourceMeta(log: DuolingoLog): string {
  const pages = Math.max(1, Number(log.page_count) || 1);
  if (log.source_type === 'pdf') {
    return pages > 1 ? `1 PDF · ${pages} hal` : '1 PDF';
  }
  if (log.source_type === 'mixed') {
    return `${pages} file`;
  }
  return `${pages} layar`;
}

function renderStatusBadge(status?: 'new' | 'learning' | 'mastered') {
  if (status === 'mastered') {
    return (
      <span className="shrink-0 rounded-md border border-duo-green/35 bg-duo-green/12 px-2 py-0.5 text-[10px] font-semibold text-duo-green">
        Hafal Kuat
      </span>
    );
  }
  if (status === 'learning') {
    return (
      <span className="shrink-0 rounded-md border border-duo-yellow/35 bg-duo-yellow/12 px-2 py-0.5 text-[10px] font-semibold text-duo-yellow">
        Proses
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-md border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[10px] font-semibold text-duo-muted">
      Baru
    </span>
  );
}

export function DuolingoLogDrawer(props: DuolingoLogDrawerProps) {
  if (!props.logId) return null;
  return (
    <DuolingoLogDrawerContent
      key={props.logId}
      logId={props.logId}
      onClose={props.onClose}
      onPracticeLog={props.onPracticeLog}
      onDeleted={props.onDeleted}
    />
  );
}

function DuolingoLogDrawerContent({
  logId,
  onClose,
  onPracticeLog,
  onDeleted,
}: {
  logId: string;
  onClose: () => void;
  onPracticeLog: (logId: string) => void;
  onDeleted?: (logId: string) => void;
}) {
  const { toast } = useToast();
  const [log, setLog] = useState<DuolingoLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/duolingo/logs?id=${encodeURIComponent(logId)}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          log?: DuolingoLog;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.log) {
          setError(data.error || 'Catatan jurnal tidak ditemukan.');
        } else {
          setLog(data.log);
        }
      })
      .catch(() => {
        if (active) setError('Gagal memuat detail jurnal.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [logId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting && !confirmDeleteOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleting, confirmDeleteOpen, onClose]);

  const handleConfirmDelete = async () => {
    if (!log || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/duolingo/logs?id=${encodeURIComponent(log.id)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast(data.error || 'Gagal menghapus catatan jurnal.');
        setDeleting(false);
        setConfirmDeleteOpen(false);
        return;
      }
      toast('Catatan jurnal berhasil dihapus.');
      setConfirmDeleteOpen(false);
      onClose();
      onDeleted?.(log.id);
    } catch {
      toast('Gagal menghubungi server.');
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  };

  const topics = Array.isArray(log?.topics_json) ? log.topics_json : [];
  const patterns = Array.isArray(log?.patterns_json) ? log.patterns_json : [];
  const mistakes = Array.isArray(log?.mistakes_json) ? log.mistakes_json : [];
  const savedWords = Array.isArray(log?.saved_words_json)
    ? log.saved_words_json
    : [];

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4 animate-fade-in"
        onClick={() => {
          if (!deleting) onClose();
        }}
      >
        <div
          className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-duo-line bg-duo-card shadow-2xl sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-duo-line px-5 py-4">
            <div className="min-w-0">
              {loading ? (
                <div className="space-y-2">
                  <div className="h-3.5 w-36 animate-pulse rounded bg-duo-line" />
                  <div className="h-5 w-56 animate-pulse rounded bg-duo-line" />
                </div>
              ) : log ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-duo-muted">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatIndoLongDate(log.log_date)}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      {log.source_type === 'pdf' ? (
                        <FileText className="h-3.5 w-3.5" />
                      ) : (
                        <Images className="h-3.5 w-3.5" />
                      )}
                      {formatSourceMeta(log)}
                    </span>
                    {log.estimated_level && (
                      <span className="rounded-md border border-duo-blue/35 bg-duo-blue/12 px-1.5 py-0.5 text-[10px] font-semibold text-duo-blue">
                        {log.estimated_level}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-base font-bold tracking-tight text-duo-text sm:text-lg">
                    {log.summary_title}
                  </h2>
                </>
              ) : (
                <h2 className="text-base font-bold text-duo-text">
                  Detail Jurnal Duolingo
                </h2>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {log && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="rounded-lg p-1.5 text-duo-muted transition hover:bg-duo-red/10 hover:text-duo-red disabled:opacity-40"
                  title="Hapus log"
                  aria-label="Hapus log"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                disabled={deleting}
                onClick={onClose}
                className="rounded-lg p-1.5 text-duo-muted transition hover:bg-duo-card-sub hover:text-duo-text disabled:opacity-40"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {loading ? (
              <div className="space-y-3">
                <div className="h-20 animate-pulse rounded-xl bg-duo-card-sub" />
                <div className="h-24 animate-pulse rounded-xl bg-duo-card-sub" />
                <div className="h-28 animate-pulse rounded-xl bg-duo-card-sub" />
              </div>
            ) : error || !log ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-duo-red/35 bg-duo-red/10 p-4 text-xs text-duo-text">
                <AlertCircle className="h-4 w-4 shrink-0 text-duo-red" />
                <span>{error || 'Catatan tidak ditemukan.'}</span>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 1. Ringkasan & Pola Kalimat */}
                <div className="rounded-xl border border-duo-line bg-duo-card-sub p-4">
                  <div className="text-[11px] font-semibold tracking-wider text-duo-muted uppercase">
                    Ringkasan Materi
                  </div>
                  {log.activity_summary && (
                    <p className="mt-1.5 text-sm leading-relaxed text-duo-text/95">
                      {log.activity_summary}
                    </p>
                  )}

                  {topics.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {topics.map((topic) => (
                        <span
                          key={topic}
                          className="rounded-md border border-duo-line bg-duo-bg px-2 py-0.5 text-[11px] font-medium text-duo-muted"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                  )}

                  {patterns.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-duo-line pt-3">
                      <div className="text-[11px] font-semibold tracking-wider text-duo-muted uppercase">
                        Pola Kalimat
                      </div>
                      {patterns.map((p, idx) => (
                        <div key={idx} className="text-xs leading-relaxed">
                          <div className="font-semibold text-duo-blue">
                            {p.pattern}
                          </div>
                          {p.exampleFromSs && (
                            <div className="italic text-duo-text/90">
                              “{p.exampleFromSs}”
                            </div>
                          )}
                          {p.indoNote && (
                            <div className="text-duo-muted">{p.indoNote}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Kesalahan di Duolingo */}
                {mistakes.length > 0 && (
                  <div className="rounded-xl border border-duo-red/35 bg-duo-red/8 p-4">
                    <div className="text-xs font-semibold text-duo-red">
                      Kesalahan di Duolingo ({mistakes.length})
                    </div>
                    <div className="mt-2.5 space-y-2">
                      {mistakes.map((m, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg bg-duo-bg/75 p-2.5 text-xs"
                        >
                          {m.wrongText && (
                            <div className="text-duo-red line-through opacity-85">
                              {m.wrongText}
                            </div>
                          )}
                          {m.correctText && (
                            <div className="font-semibold text-duo-green">
                              → {m.correctText}
                            </div>
                          )}
                          {m.reason && (
                            <div className="mt-1 text-[11px] text-duo-muted">
                              {m.reason}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3. Kata dari Sesi Ini */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-duo-text">
                    Kata dari Sesi Ini ({savedWords.length})
                  </div>
                  {savedWords.length === 0 ? (
                    <div className="rounded-xl border border-duo-line bg-duo-card-sub p-3 text-xs text-duo-muted">
                      Tidak ada kata baru yang disimpan pada catatan ini.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {savedWords.map((item, idx) => (
                        <div
                          key={`${item.word}-${idx}`}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-duo-line bg-duo-bg px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                speakBrowser(
                                  item.word,
                                  log.target_lang || 'English'
                                )
                              }
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-duo-line bg-duo-card-sub text-duo-blue transition hover:border-duo-blue/60"
                              title="Dengar pelafalan"
                              aria-label={`Dengar ${item.word}`}
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                            <div className="min-w-0 truncate">
                              <span className="font-semibold text-duo-text">
                                {item.word}
                              </span>
                              <span className="ml-1.5 text-duo-muted">
                                = {item.meaning}
                              </span>
                            </div>
                          </div>
                          {renderStatusBadge(item.currentStatus)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          {log && !loading && (
            <div className="flex flex-col gap-2 border-t border-duo-line bg-duo-card px-5 py-3.5 sm:flex-row">
              {savedWords.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPracticeLog(log.id)}
                  className="duo-btn duo-btn-primary flex-1 text-sm"
                >
                  <Play className="h-4 w-4" />
                  Latih Materi Hari Ini
                </button>
              )}
              <Link
                href={`/speaking?tab=live&logId=${encodeURIComponent(log.id)}`}
                onClick={onClose}
                className={`duo-btn ${
                  savedWords.length > 0 ? 'duo-btn-ghost' : 'duo-btn-primary flex-1'
                } text-sm`}
              >
                <Mic
                  className={`h-4 w-4 ${
                    savedWords.length > 0 ? 'text-duo-green' : ''
                  }`}
                />
                Ngobrol Pakai Topik Ini
              </Link>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmDeleteOpen}
        icon="🗑️"
        title="Hapus Catatan Jurnal?"
        description="Catatan jurnal sesi ini akan dihapus dari riwayat. Kartu kosakata yang sudah tersimpan di daftarmu tetap aman."
        confirmLabel="Ya, Hapus Log"
        variant="red"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
