'use client';

import React, { useMemo, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { useToast } from '@/components/providers/ToastProvider';
import { ENABLE_MULTILANG, getAllowedLanguages } from '@/lib/feature-flags';
import { parseV1VocabCsv } from '@/lib/csv-import';

interface CsvImportModalProps {
  open: boolean;
  defaultLang: string;
  existingWordSet: Set<string>;
  onClose: () => void;
  onImported: () => Promise<void>;
}

export function CsvImportModal({
  open,
  defaultLang,
  existingWordSet,
  onClose,
  onImported,
}: CsvImportModalProps) {
  const { toast } = useToast();
  const [csvLang, setCsvLang] = useState(defaultLang);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [importing, setImporting] = useState(false);

  // Client-side dry-run preview before hitting Supabase
  const preview = useMemo(() => {
    if (!csvText.trim()) return null;
    try {
      const parsed = parseV1VocabCsv(csvText);
      const newCount = parsed.rows.filter(
        (r) => !existingWordSet.has(r.word.toLowerCase())
      ).length;
      const updateCount = parsed.rows.length - newCount;
      return {
        ok: true as const,
        rows: parsed.rows,
        skippedCount: parsed.skippedCount,
        newCount,
        updateCount,
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Format CSV tidak valid.',
      };
    }
  }, [csvText, existingWordSet]);

  const handleClose = () => {
    if (importing) return;
    setCsvText('');
    setCsvFileName('');
    setCsvLang(defaultLang);
    onClose();
  };

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleImport = async () => {
    if (!csvText.trim() || !preview?.ok || preview.rows.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'csv',
          targetLang: ENABLE_MULTILANG ? csvLang : defaultLang,
          csvText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal mengimport CSV.');
        return;
      }
      toast(
        `Berhasil import ${data.imported} kata ke ${data.targetLang}!${
          data.skippedCount ? ` (${data.skippedCount} baris kosong dilewati)` : ''
        }`
      );
      setCsvText('');
      setCsvFileName('');
      onClose();
      await onImported();
    } catch {
      toast('Gagal menghubungi server saat import CSV.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#080e12]/80 p-4 backdrop-blur-xs">
      <div className="duo-card max-h-[90dvh] w-full max-w-lg overflow-y-auto p-5 sm:p-6 animate-fade-in">
        <div className="flex items-center justify-between border-b border-duo-line pb-3">
          <h2 className="flex items-center gap-2 text-base font-black text-duo-text">
            <Upload className="h-4 w-4 text-duo-blue" />
            Import CSV V1 (dengan Dry-Run Preview)
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="text-duo-muted hover:text-duo-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-duo-muted">
          Upload file <code>.csv</code> hasil export Google Sheets V1 atau CSV
          dengan kolom <code>Word</code> &amp; <code>Meaning</code>. Sistem akan
          mengecek baris valid vs dilewati sebelum menulis ke Supabase.
        </p>

        <div className="mt-4 space-y-3">
          {ENABLE_MULTILANG && (
            <div>
              <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                Simpan ke Bahasa Target
              </label>
              <select
                value={csvLang}
                onChange={(e) => setCsvLang(e.target.value)}
                className="duo-input"
              >
                {getAllowedLanguages().map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
              Pilih File CSV (.csv)
            </label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="duo-input cursor-pointer text-sm file:mr-3 file:rounded-[2px] file:border-0 file:bg-duo-blue file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#0c1316]"
            />
          </div>

          {/* Dry-Run Preview Panel */}
          {preview && (
            <div className="rounded-xl border border-duo-line bg-duo-bg p-3.5 text-xs space-y-2.5">
              {!preview.ok ? (
                <div className="font-bold text-duo-red">❌ {preview.error}</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold">
                    <span className="text-duo-green">
                      ✅ {preview.rows.length} baris valid ({csvFileName})
                    </span>
                    <span className="text-duo-muted">
                      Baru: <b className="text-duo-text">{preview.newCount}</b> ·
                      Update: <b className="text-duo-blue">{preview.updateCount}</b> ·
                      Dilewati: <b className="text-duo-yellow">{preview.skippedCount}</b>
                    </span>
                  </div>

                  {preview.rows.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-duo-line">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-duo-card-sub text-duo-muted">
                          <tr>
                            <th className="px-2 py-1.5">Word</th>
                            <th className="px-2 py-1.5">Meaning</th>
                            <th className="px-2 py-1.5">SM-2</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-duo-line">
                          {preview.rows.slice(0, 5).map((r) => (
                            <tr key={r.word}>
                              <td className="px-2 py-1.5 font-bold text-duo-text">
                                {r.word}
                              </td>
                              <td className="px-2 py-1.5 text-duo-muted">
                                {r.meaning}
                              </td>
                              <td className="px-2 py-1.5 text-duo-blue">
                                r:{r.reps} · {r.interval_days}h
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {preview.rows.length > 5 && (
                        <div className="bg-duo-card-sub px-2 py-1 text-center text-[10px] text-duo-muted">
                          +{preview.rows.length - 5} baris lainnya...
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="duo-btn duo-btn-ghost text-xs"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={
                importing || !preview?.ok || (preview.ok && preview.rows.length === 0)
              }
              onClick={() => void handleImport()}
              className="duo-btn duo-btn-primary text-xs"
            >
              {importing
                ? 'Mengimport...'
                : `Import ${preview?.ok ? preview.rows.length : ''} Kartu`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
