'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import {
  SUPPORTED_LANGUAGES,
  todayDateString,
  toLocalDateString,
  type VocabCard,
} from '@/types/database';

type FilterKey = 'all' | 'today' | 'yesterday' | 'week' | 'due' | 'mature';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'today', label: 'Hari ini' },
  { key: 'yesterday', label: 'Kemarin' },
  { key: 'week', label: '7 Hari' },
  { key: 'due', label: 'Perlu Review' },
  { key: 'mature', label: 'Hafal Kuat' },
];

export default function VocabPage() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [words, setWords] = useState<VocabCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  // Add panel state
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [unitTag, setUnitTag] = useState('');
  const [useAiEnrich, setUseAiEnrich] = useState(true);
  const [adding, setAdding] = useState(false);
  const [addFeedback, setAddFeedback] = useState('');

  // Edit modal state
  const [editing, setEditing] = useState<VocabCard | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [enrichingOne, setEnrichingOne] = useState(false);

  // CSV Import modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvLang, setCsvLang] = useState(profile.target_lang);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  // Delete confirm state
  const [deletingCard, setDeletingCard] = useState<VocabCard | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadWords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as { words: VocabCard[] };
        setWords(data.words || []);
      }
    } catch {
      toast('Gagal memuat daftar kosakata.');
    } finally {
      setLoading(false);
    }
  }, [profile.target_lang, toast]);

  useEffect(() => {
    let active = true;
    fetch(`/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { words?: VocabCard[] } | null) => {
        if (active && data?.words) {
          setWords(data.words);
        }
      })
      .catch(() => {
        if (active) toast('Gagal memuat daftar kosakata.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile.target_lang, toast]);

  const detectedCount = useMemo(
    () =>
      bulkText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean).length,
    [bulkText]
  );

  const filteredWords = useMemo(() => {
    const term = search.trim().toLowerCase();
    const today = todayDateString();
    const dToday = new Date(`${today}T00:00:00`).getTime();

    return words.filter((w) => {
      const matchText =
        !term ||
        w.word.toLowerCase().includes(term) ||
        w.meaning.toLowerCase().includes(term) ||
        w.notes.toLowerCase().includes(term) ||
        w.ipa_phonetics.toLowerCase().includes(term) ||
        w.unit.toLowerCase().includes(term);

      if (!matchText) return false;
      if (filter === 'all') return true;

      const addedDay = toLocalDateString(w.created_at);
      const diffAdded = addedDay
        ? Math.round(
            (dToday - new Date(`${addedDay}T00:00:00`).getTime()) / 86400000
          )
        : 999;

      if (filter === 'today') return diffAdded === 0;
      if (filter === 'yesterday') return diffAdded === 1;
      if (filter === 'week') return diffAdded >= 0 && diffAdded <= 7;
      if (filter === 'due') return String(w.due_date).slice(0, 10) <= today;
      if (filter === 'mature') return w.interval_days >= 21;
      return true;
    });
  }, [words, search, filter]);

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;
    setAdding(true);
    setAddFeedback('');
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          targetLang: profile.target_lang,
          text: bulkText,
          unit: unitTag,
          useAI: useAiEnrich,
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan kata');
        return;
      }

      const parts = [
        `✅ ${data.added} kata berhasil disimpan ke ${profile.target_lang}${
          data.aiUsed ? ' (dilengkapi AI + IPA ✨)' : ''
        }.`,
      ];
      if (data.skipped?.length) {
        parts.push(`⏭️ Sudah ada: ${data.skipped.join(', ')}`);
      }
      if (data.noMeaning?.length) {
        parts.push(`⚠️ Belum ada arti: ${data.noMeaning.join(', ')}`);
      }
      if (data.aiError) {
        parts.push(`ℹ️ ${data.aiError}`);
      }
      setAddFeedback(parts.join('\n'));

      if (data.added > 0) {
        setBulkText('');
        playSoundFx('correct');
        toast(`Berhasil menambah ${data.added} kata!`);
        void loadWords();
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditSaving(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editing.id,
          word: editing.word,
          meaning: editing.meaning,
          ipa_phonetics: editing.ipa_phonetics,
          example: editing.example,
          example_translation: editing.example_translation,
          unit: editing.unit,
          notes: editing.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal memperbarui kata');
        return;
      }
      setWords((prev) =>
        prev.map((w) => (w.id === editing.id ? (data.word as VocabCard) : w))
      );
      setEditing(null);
      toast('Perubahan kosakata tersimpan ✅');
    } catch {
      toast('Gagal menyimpan perubahan.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleEnrichEditingCard = async () => {
    if (!editing || !editing.word.trim()) return;
    setEnrichingOne(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'enrich-one',
          targetLang: profile.target_lang,
          word: editing.word,
          meaning: editing.meaning,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal AI Enrich');
        return;
      }
      const e = data.enriched || {};
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              word: e.word || prev.word,
              meaning: prev.meaning || e.meaning || '',
              ipa_phonetics: e.ipa || prev.ipa_phonetics,
              example: e.example || prev.example,
              example_translation:
                e.exampleTranslation || prev.example_translation,
              notes: e.notes || prev.notes,
            }
          : null
      );
      toast('Fonetik IPA, contoh & catatan dilengkapi AI ✨');
    } catch {
      toast('Gagal memanggil AI Enrich.');
    } finally {
      setEnrichingOne(false);
    }
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const text = await file.text();
    setCsvText(text);
  };

  const handleImportCsv = async () => {
    if (!csvText.trim()) {
      toast('Pilih file CSV dari Google Sheets V1 terlebih dahulu.');
      return;
    }
    setImportingCsv(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'csv',
          targetLang: csvLang,
          csvText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal import CSV');
        return;
      }
      playSoundFx('correct');
      toast(
        `Berhasil import ${data.imported} kata ke ${data.targetLang}!${
          data.skippedCount ? ` (${data.skippedCount} baris dilewati)` : ''
        }`,
        4500
      );
      setCsvModalOpen(false);
      setCsvText('');
      setCsvFileName('');
      if (csvLang === profile.target_lang) {
        void loadWords();
      }
    } catch {
      toast('Gagal mengunggah CSV.');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCard) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/vocab?id=${encodeURIComponent(deletingCard.id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setWords((prev) => prev.filter((w) => w.id !== deletingCard.id));
        toast('Kata berhasil dihapus');
      } else {
        toast('Gagal menghapus kata');
      }
    } catch {
      toast('Gagal menghapus kata');
    } finally {
      setDeleting(false);
      setDeletingCard(null);
    }
  };

  const renderDueLabel = (dueDate: string) => {
    const today = todayDateString();
    const diff = Math.round(
      (new Date(`${dueDate.slice(0, 10)}T00:00:00`).getTime() -
        new Date(`${today}T00:00:00`).getTime()) /
        86400000
    );
    if (Number.isNaN(diff) || diff <= 0) {
      return <span className="font-extrabold text-duo-yellow">hari ini</span>;
    }
    if (diff === 1) return <span>besok</span>;
    return <span>{diff} hari lagi</span>;
  };

  const isRussian = profile.target_lang === 'Russian';
  const placeholderText = isRussian
    ? 'Привет - Halo\nСпасибо - Terima kasih\nХорошо - Bagus / Oke'
    : profile.target_lang === 'English'
      ? 'abundant - melimpah\ninevitable - tak terhindarkan\nobscure - kabur / tidak jelas'
      : 'kostet - harga\nkelner - pelayan\ntisch - meja';

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Top Action Bar */}
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-duo-text">
              📚 Kosakata {profile.target_lang}
            </h1>
            <p className="mt-0.5 text-xs text-duo-muted">
              Terpisah total per bahasa · {words.length} kata tersimpan
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAddPanel((v) => !v)}
              className="duo-btn duo-btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              Tambah Kata
            </button>
            <button
              type="button"
              onClick={() => {
                setCsvLang(profile.target_lang);
                setCsvModalOpen(true);
              }}
              className="duo-btn duo-btn-blue text-xs"
            >
              <Upload className="h-4 w-4" />
              Import CSV V1
            </button>
          </div>
        </div>

        {/* Collapsible Add Words Panel */}
        {showAddPanel && (
          <form
            onSubmit={handleBulkAdd}
            className="duo-card-sub mt-4 space-y-3 p-4 animate-fade-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-duo-blue">
                ➕ Tambah Kosakata Baru ({profile.target_lang})
              </h2>
              <button
                type="button"
                onClick={() => setShowAddPanel(false)}
                className="text-duo-muted hover:text-duo-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-duo-muted">
              Satu kata per baris: <code>kata - arti</code> atau cukup ketik{' '}
              <code>kata</code> saja agar AI melengkapi arti, fonetik IPA, sinonim,
              dan contoh kalimat!
            </p>

            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={placeholderText}
              className="duo-input min-h-[104px]"
            />

            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-duo-muted">
                {detectedCount} kata terdeteksi
              </span>
              {detectedCount > 0 && (
                <span className="text-duo-yellow">✨ Siap disimpan</span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={unitTag}
                onChange={(e) => setUnitTag(e.target.value)}
                placeholder="Tag Unit / Topik (opsional, misal: TOEFL Reading)"
                className="duo-input"
              />
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-duo-line bg-duo-bg px-3 py-2 text-xs font-bold text-duo-text">
                <input
                  type="checkbox"
                  checked={useAiEnrich}
                  onChange={(e) => setUseAiEnrich(e.target.checked)}
                  className="h-4 w-4 accent-duo-green"
                />
                <span>Lengkapi arti, IPA &amp; contoh pakai AI ✨</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={detectedCount === 0 || adding}
              className="duo-btn duo-btn-primary w-full"
            >
              {adding
                ? useAiEnrich
                  ? 'AI sedang melengkapi IPA & contoh...'
                  : 'Menyimpan...'
                : `Simpan ${detectedCount || ''} Kosakata`}
            </button>

            {addFeedback && (
              <div className="whitespace-pre-line rounded-xl border border-duo-line bg-duo-bg p-3 text-xs leading-relaxed text-duo-text">
                {addFeedback}
              </div>
            )}
          </form>
        )}

        {/* Search & Filter Chips */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-duo-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kata, fonetik IPA, arti, atau tag unit..."
            className="duo-input pl-10"
          />
        </div>

        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`shrink-0 rounded-full border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                filter === f.key
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                  : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Words List */}
        <div className="mt-4 divide-y divide-duo-line">
          {loading ? (
            <div className="py-10 text-center text-sm text-duo-muted">
              Memuat kosakata...
            </div>
          ) : filteredWords.length === 0 ? (
            <div className="py-10 text-center text-sm text-duo-muted">
              {words.length === 0
                ? `Belum ada kata untuk ${profile.target_lang}. Klik "Tambah Kata" atau "Import CSV V1"!`
                : 'Tidak ada kata yang cocok dengan filter ini.'}
            </div>
          ) : (
            filteredWords.map((w) => (
              <div
                key={w.id}
                className="flex items-start justify-between gap-3 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-black text-duo-text">
                      {w.word}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakBrowser(w.word, profile.target_lang)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-duo-blue text-white active:scale-95"
                      title="Dengar pengucapan"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                    {w.ipa_phonetics && (
                      <span className="rounded-md bg-duo-bg px-1.5 py-0.5 font-mono text-xs text-duo-blue">
                        {w.ipa_phonetics}
                      </span>
                    )}
                    {w.notes && (
                      <span className="rounded-md border border-duo-yellow/35 bg-duo-yellow/10 px-2 py-0.5 text-[11px] font-bold text-duo-yellow">
                        {w.notes}
                      </span>
                    )}
                  </div>

                  <div className="mt-1 text-sm text-duo-muted">
                    <span className="font-semibold text-duo-text/90">
                      {w.meaning}
                    </span>
                    {w.unit && (
                      <span className="ml-2 text-xs text-duo-blue">
                        · {w.unit}
                      </span>
                    )}
                  </div>

                  {w.example && (
                    <div className="mt-1 text-xs italic text-duo-muted">
                      “{w.example}”
                      {w.example_translation
                        ? ` — ${w.example_translation}`
                        : ''}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5 text-xs text-duo-muted">
                  <div>{renderDueLabel(w.due_date)}</div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing({ ...w })}
                      title="Edit kata"
                      className="rounded-lg border border-duo-line p-1.5 text-duo-muted transition hover:border-duo-blue hover:text-duo-blue"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingCard(w)}
                      title="Hapus kata"
                      className="rounded-lg border border-duo-line p-1.5 text-duo-muted transition hover:border-duo-red hover:text-duo-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* EDIT WORD MODAL */}
      {editing && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-[#0a0f12]/85 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget && !editSaving) setEditing(null);
          }}
        >
          <div className="duo-card max-h-[90dvh] w-full max-w-[520px] overflow-y-auto p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-black text-duo-text">
                ✏️ Edit Kosakata
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-duo-muted hover:text-duo-text"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                    Kata ({profile.target_lang})
                  </label>
                  <input
                    required
                    value={editing.word}
                    onChange={(e) =>
                      setEditing({ ...editing, word: e.target.value })
                    }
                    className="duo-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                    Fonetik IPA / Cara Baca
                  </label>
                  <input
                    value={editing.ipa_phonetics}
                    onChange={(e) =>
                      setEditing({ ...editing, ipa_phonetics: e.target.value })
                    }
                    placeholder="/ɪnˈev.ɪ.tə.bəl/"
                    className="duo-input font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                  Arti ({profile.native_lang})
                </label>
                <input
                  required
                  value={editing.meaning}
                  onChange={(e) =>
                    setEditing({ ...editing, meaning: e.target.value })
                  }
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                  Contoh Kalimat
                </label>
                <input
                  value={editing.example}
                  onChange={(e) =>
                    setEditing({ ...editing, example: e.target.value })
                  }
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                  Terjemahan Contoh
                </label>
                <input
                  value={editing.example_translation}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      example_translation: e.target.value,
                    })
                  }
                  className="duo-input"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                    Unit / Tag
                  </label>
                  <input
                    value={editing.unit}
                    onChange={(e) =>
                      setEditing({ ...editing, unit: e.target.value })
                    }
                    className="duo-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                    Catatan / Sinonim TOEFL
                  </label>
                  <input
                    value={editing.notes}
                    onChange={(e) =>
                      setEditing({ ...editing, notes: e.target.value })
                    }
                    className="duo-input"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={enrichingOne}
                onClick={handleEnrichEditingCard}
                className="duo-btn duo-btn-yellow w-full text-xs"
              >
                <Sparkles className="h-4 w-4" />
                {enrichingOne
                  ? 'Meminta AI melengkapi IPA & contoh...'
                  : 'Lengkapi IPA, Contoh & Sinonim Otomatis pakai AI'}
              </button>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="duo-btn duo-btn-ghost flex-1"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="duo-btn duo-btn-primary flex-1"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IMPORT CSV V1 MODAL */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-[#0a0f12]/85 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget && !importingCsv) {
              setCsvModalOpen(false);
            }
          }}
        >
          <div className="duo-card w-full max-w-[500px] p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-black text-duo-text">
                📥 Import CSV dari Duo-Review V1
              </h2>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="text-duo-muted hover:text-duo-text"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-duo-muted">
              Buka Google Sheet V1 → tab <code>Vocab_&lt;username&gt;</code> →{' '}
              <b>File &gt; Download &gt; CSV (.csv)</b>. Seluruh jadwal SM-2 (
              <code>Repetitions</code>, <code>EaseFactor</code>,{' '}
              <code>IntervalDays</code>, <code>DueDate</code>, <code>Lapses</code>
              ) akan ikut berpindah dengan aman!
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                  Simpan ke Bahasa Target
                </label>
                <select
                  value={csvLang}
                  onChange={(e) => setCsvLang(e.target.value)}
                  className="duo-input"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
                  Pilih File CSV (.csv)
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileChange}
                  className="duo-input cursor-pointer text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-duo-blue file:px-3 file:py-1.5 file:text-xs file:font-extrabold file:text-white"
                />
                {csvFileName && (
                  <div className="mt-1.5 text-xs font-bold text-duo-green">
                    ✅ File siap: {csvFileName} (
                    {Math.max(
                      0,
                      csvText.split(/\r?\n/).filter((l) => l.trim()).length - 1
                    )}{' '}
                    baris data)
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => setCsvModalOpen(false)}
                className="duo-btn duo-btn-ghost flex-1"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!csvText || importingCsv}
                onClick={handleImportCsv}
                className="duo-btn duo-btn-primary flex-1"
              >
                {importingCsv ? 'Mengimpor...' : 'Mulai Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deletingCard)}
        icon="🗑️"
        title="Hapus Kosakata?"
        description={`Yakin ingin menghapus kata "${deletingCard?.word || ''}" dari daftar ${profile.target_lang}?`}
        confirmLabel="Ya, Hapus"
        variant="red"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingCard(null)}
      />
    </div>
  );
}
