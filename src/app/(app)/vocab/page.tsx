'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Download, Plus, Upload, X } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { DuolingoScanModal } from '@/components/duolingo/DuolingoScanModal';
import {
  VocabFilterBar,
  type VocabSourceFilter,
  type VocabStatusFilter,
} from '@/components/vocab/VocabFilterBar';
import { VocabList } from '@/components/vocab/VocabList';
import { CsvImportModal } from '@/components/vocab/CsvImportModal';
import { VocabEditModal } from '@/components/vocab/VocabEditModal';
import { STARTER_DECKS } from '@/lib/curriculum/starter-decks';
import { playSoundFx } from '@/lib/audio-fx';
import {
  todayDateString,
  toLocalDateString,
  type VocabCard,
} from '@/types/database';

const MISTAKE_SOURCES = new Set([
  'speaking',
  'shadowing',
  'writing',
  'toefl_structure',
  'toefl_error',
  'toefl_vocab',
  'toefl_reading',
  'toefl_listening',
  'mock_itp',
  'mock_ibt',
]);

export default function VocabPage() {
  const router = useRouter();
  const { profile, advancedMode } = useAppContext();
  const { toast } = useToast();

  const [words, setWords] = useState<VocabCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<VocabStatusFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<VocabSourceFilter>('all');

  // Bulk Add state
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [unitTag, setUnitTag] = useState('');
  const [useAiEnrich, setUseAiEnrich] = useState(true);
  const [adding, setAdding] = useState(false);
  const [addFeedback, setAddFeedback] = useState('');

  // Modals
  const [editing, setEditing] = useState<VocabCard | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [deletingCard, setDeletingCard] = useState<VocabCard | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [seedingDeck, setSeedingDeck] = useState<string | null>(null);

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
          if (data.words.length === 0) {
            setShowAddPanel(true);
          }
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

  const existingWordSet = useMemo(
    () => new Set(words.map((w) => w.word.toLowerCase())),
    [words]
  );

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
        (w.word || '').toLowerCase().includes(term) ||
        (w.meaning || '').toLowerCase().includes(term) ||
        (w.notes || '').toLowerCase().includes(term) ||
        (w.ipa_phonetics || '').toLowerCase().includes(term) ||
        (w.unit || '').toLowerCase().includes(term) ||
        (w.grammar_tag || '').toLowerCase().includes(term);

      if (!matchText) return false;

      // Source filter
      const src = String(w.source_module || 'manual');
      if (sourceFilter === 'mistakes' && !MISTAKE_SOURCES.has(src)) return false;
      if (sourceFilter === 'starter' && src !== 'starter_deck') return false;
      if (
        sourceFilter === 'manual' &&
        (src === 'starter_deck' || MISTAKE_SOURCES.has(src))
      ) {
        return false;
      }

      // Status filter
      const due = String(w.due_date || '').slice(0, 10);
      const addedDay = toLocalDateString(w.created_at);
      const addedMs = addedDay
        ? new Date(`${addedDay}T00:00:00`).getTime()
        : 0;
      const ageDays = addedMs ? Math.round((dToday - addedMs) / 86400000) : 999;

      if (statusFilter === 'due') return due <= today;
      if (statusFilter === 'new') return (w.total_reviews || 0) === 0;
      if (statusFilter === 'learning') {
        return (w.total_reviews || 0) > 0 && (w.interval_days || 0) < 21;
      }
      if (statusFilter === 'struggling') return (w.lapses || 0) >= 2;
      if (statusFilter === 'mature') return (w.interval_days || 0) >= 21;
      if (statusFilter === 'today') return addedDay === today;
      if (statusFilter === 'week') return ageDays >= 0 && ageDays <= 6;
      return true;
    });
  }, [words, search, statusFilter, sourceFilter]);

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (detectedCount === 0) return;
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
          unit: unitTag.trim(),
          useAI: useAiEnrich,
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan kosakata.');
        return;
      }
      const lines = [
        `✅ ${data.added} kata berhasil disimpan ke ${profile.target_lang}${
          data.aiUsed ? ' (dilengkapi AI ✨)' : ''
        }`,
      ];
      if (data.skipped?.length) {
        lines.push(`⏭️ Dilewati (sudah ada): ${data.skipped.join(', ')}`);
      }
      if (data.noMeaning?.length) {
        lines.push(`⚠️ Belum ada arti: ${data.noMeaning.join(', ')}`);
      }
      setAddFeedback(lines.join('\n'));
      if (data.added > 0) {
        playSoundFx('correct');
        setBulkText('');
        await loadWords();
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteConfirm = async () => {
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

  const handleSeedDeck = async (deckId: string, title: string) => {
    setSeedingDeck(deckId);
    try {
      const res = await fetch('/api/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'seed-starter-deck',
          date: todayDateString(),
          deckId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast(
          data.seededCount > 0
            ? `✅ ${data.seededCount} kartu "${title}" masuk ke SM-2!`
            : `Semua kartu "${title}" sudah ada.`
        );
        await loadWords();
      }
    } catch {
      toast('Gagal memasang Starter Deck.');
    } finally {
      setSeedingDeck(null);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-duo-text">
              {advancedMode ? `Kosakata ${profile.target_lang}` : 'Kosakata Saya'}
            </h1>
            <p className="mt-0.5 text-xs text-duo-muted">
              {advancedMode
                ? `${words.length} kartu tersimpan · filter status SM-2 & Mistake Bank`
                : `${words.length} kata tersimpan dari Duolingo & latihanmu`}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setScanModalOpen(true)}
              className="duo-btn duo-btn-blue text-xs"
            >
              <Camera className="h-4 w-4" /> Setor SS / PDF
            </button>
            <button
              type="button"
              onClick={() => setShowAddPanel((v) => !v)}
              className="duo-btn duo-btn-primary text-xs"
            >
              <Plus className="h-4 w-4" /> {advancedMode ? 'Tambah Kata' : 'Ketik Manual'}
            </button>
            {advancedMode && (
              <button
                type="button"
                onClick={() => setCsvModalOpen(true)}
                className="duo-btn duo-btn-blue text-xs"
              >
                <Upload className="h-4 w-4" /> Import CSV V1
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Bulk Add Form */}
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
              Satu kata per baris — cukup ketik katanya saja (misal <code>afford</code>) biar AI otomatis isi arti &amp; contohnya.
            </p>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'afford\nreluctant\nschedule\nget used to'}
              className="duo-input min-h-[104px]"
            />
            {advancedMode ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={unitTag}
                  onChange={(e) => setUnitTag(e.target.value)}
                  placeholder="Tag Unit / Topik (opsional)"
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
            ) : (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-duo-line bg-duo-bg px-3 py-2 text-xs font-bold text-duo-text">
                <input
                  type="checkbox"
                  checked={useAiEnrich}
                  onChange={(e) => setUseAiEnrich(e.target.checked)}
                  className="h-4 w-4 accent-duo-green"
                />
                <span>Isi arti &amp; contoh kalimat otomatis pakai AI ✨</span>
              </label>
            )}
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
              <div className="whitespace-pre-line rounded-xl border border-duo-line bg-duo-bg p-3 text-xs text-duo-text">
                {addFeedback}
              </div>
            )}
          </form>
        )}

        {/* Quick Starter Deck Strip when user has few cards */}
        {!loading && words.length < 15 && profile.target_lang === 'English' && (
          <div className="mt-4 rounded-xl border border-duo-green/35 bg-duo-green/[0.06] p-3.5">
            <div className="text-xs font-black text-duo-green uppercase">
              {advancedMode
                ? '📦 Starter Deck Siap Pakai (Gratis · 0 Kuota AI)'
                : '📦 Butuh kata cepat buat mulai latihan?'}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(advancedMode ? STARTER_DECKS : STARTER_DECKS.slice(0, 2)).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={seedingDeck === d.id}
                  onClick={() => void handleSeedDeck(d.id, d.title)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-duo-line bg-duo-bg px-3 py-1.5 text-xs font-extrabold text-duo-text hover:border-duo-green"
                >
                  <Download className="h-3.5 w-3.5 text-duo-green" />
                  {seedingDeck === d.id ? 'Memasang...' : `${d.title} (${d.items.length})`}
                </button>
              ))}
            </div>
          </div>
        )}

        <VocabFilterBar
          search={search}
          onSearchChange={setSearch}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          sourceFilter={sourceFilter}
          onSourceFilterChange={setSourceFilter}
          filteredCount={filteredWords.length}
          totalCount={words.length}
        />
      </div>

      <VocabList
        words={filteredWords}
        targetLang={profile.target_lang}
        loading={loading}
        hasAnyWords={words.length > 0}
        onEdit={setEditing}
        onDelete={setDeletingCard}
      />

      <VocabEditModal
        key={editing?.id || 'closed'}
        card={editing}
        targetLang={profile.target_lang}
        onClose={() => setEditing(null)}
        onSaved={(updated) =>
          setWords((prev) =>
            prev.map((w) => (w.id === updated.id ? updated : w))
          )
        }
      />

      <CsvImportModal
        open={csvModalOpen}
        defaultLang={profile.target_lang}
        existingWordSet={existingWordSet}
        onClose={() => setCsvModalOpen(false)}
        onImported={loadWords}
      />

      <DuolingoScanModal
        open={scanModalOpen}
        onClose={() => setScanModalOpen(false)}
        onSaved={(payload) => {
          setScanModalOpen(false);
          playSoundFx('correct');
          toast(
            payload.savedCount > 0
              ? `✅ ${payload.savedCount} kata baru ditambahkan dari SS Duolingo!`
              : payload.resetCount > 0
                ? `✅ ${payload.resetCount} kata dijadwalkan ulang hari ini!`
                : '✅ Catatan Duolingo tersimpan!'
          );
          if (payload.startNow) {
            router.push(
              payload.logId
                ? `/review?logId=${encodeURIComponent(payload.logId)}`
                : '/review'
            );
          } else {
            void loadWords();
          }
        }}
        onFallbackManualSaved={() => void loadWords()}
      />

      <ConfirmModal
        open={Boolean(deletingCard)}
        icon="🗑️"
        title="Hapus Kartu Kosakata?"
        description={`Yakin ingin menghapus kata "${deletingCard?.word || ''}" dari daftar ${profile.target_lang}?`}
        confirmLabel="Ya, Hapus"
        variant="red"
        loading={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeletingCard(null)}
      />
    </div>
  );
}
