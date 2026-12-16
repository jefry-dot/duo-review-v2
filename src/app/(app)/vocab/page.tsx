'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Camera,
  Download,
  LayoutGrid,
  MessageSquareText,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { DuolingoScanModal } from '@/components/duolingo/DuolingoScanModal';
import {
  VocabFilterBar,
  type VocabSourceFilter,
  type VocabStatusFilter,
} from '@/components/vocab/VocabFilterBar';
import { VocabList, type VocabKindTab } from '@/components/vocab/VocabList';
import { CsvImportModal } from '@/components/vocab/CsvImportModal';
import { VocabEditModal } from '@/components/vocab/VocabEditModal';
import { WordMatchModal } from '@/components/review/WordMatchModal';
import { STARTER_DECKS } from '@/lib/curriculum/starter-decks';
import { playSoundFx } from '@/lib/audio-fx';
import {
  isSentenceCard,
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
  const [kindTab, setKindTab] = useState<VocabKindTab>('words');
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
  const [wordMatchOpen, setWordMatchOpen] = useState(false);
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

  const wordCards = useMemo(
    () => words.filter((w) => !isSentenceCard(w)),
    [words]
  );

  const sentenceCards = useMemo(
    () => words.filter((w) => isSentenceCard(w)),
    [words]
  );

  const studiedStats = useMemo(() => {
    const wordsReviewed = wordCards.filter((w) => (w.total_reviews || 0) > 0).length;
    const wordsMastered = wordCards.filter((w) => (w.interval_days || 0) >= 21).length;
    const sentencesReviewed = sentenceCards.filter(
      (w) => (w.total_reviews || 0) > 0
    ).length;
    const sentencesMastered = sentenceCards.filter(
      (w) => (w.interval_days || 0) >= 21
    ).length;
    return {
      wordsReviewed,
      wordsMastered,
      sentencesReviewed,
      sentencesMastered,
    };
  }, [wordCards, sentenceCards]);

  const tabBaseCards = useMemo(() => {
    if (kindTab === 'words') return wordCards;
    if (kindTab === 'sentences') return sentenceCards;
    return words;
  }, [kindTab, wordCards, sentenceCards, words]);

  const filteredWords = useMemo(() => {
    const term = search.trim().toLowerCase();
    const today = todayDateString();
    const dToday = new Date(`${today}T00:00:00`).getTime();

    return tabBaseCards.filter((w) => {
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
  }, [tabBaseCards, search, statusFilter, sourceFilter]);

  const matchPoolCards = useMemo(() => {
    if (kindTab === 'words' && filteredWords.length >= 3) {
      return filteredWords;
    }
    return wordCards;
  }, [kindTab, filteredWords, wordCards]);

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
      <div className="duo-card-hero p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-duo-text">
              {advancedMode ? `Kosakata ${profile.target_lang}` : 'Kosakata Saya'}
            </h1>
            <p className="mt-0.5 text-xs text-duo-muted">
              {advancedMode
                ? `${wordCards.length} kata & frasa · ${sentenceCards.length} kalimat (${words.length} total SM-2)`
                : `${wordCards.length} kata & frasa · ${sentenceCards.length} kalimat tersimpan`}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {wordCards.length >= 3 && (
              <button
                type="button"
                onClick={() => setWordMatchOpen(true)}
                className="duo-btn duo-btn-secondary text-xs"
              >
                <LayoutGrid className="h-4 w-4 text-duo-blue" /> Cocokkan Kata
              </button>
            )}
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
              <h2 className="text-sm font-bold text-duo-blue">
                Tambah Kosakata Baru ({profile.target_lang})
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
                <label className="flex cursor-pointer items-center gap-2.5 border border-duo-line bg-duo-bg px-3 py-2 text-xs font-semibold text-duo-text">
                  <input
                    type="checkbox"
                    checked={useAiEnrich}
                    onChange={(e) => setUseAiEnrich(e.target.checked)}
                    className="h-4 w-4 accent-[#75b7c5]"
                  />
                  <span>Lengkapi arti &amp; contoh pakai AI</span>
                </label>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-2.5 border border-duo-line bg-duo-bg px-3 py-2 text-xs font-semibold text-duo-text">
                <input
                  type="checkbox"
                  checked={useAiEnrich}
                  onChange={(e) => setUseAiEnrich(e.target.checked)}
                  className="h-4 w-4 accent-[#75b7c5]"
                />
                <span>Isi arti &amp; contoh kalimat otomatis pakai AI</span>
              </label>
            )}
            <button
              type="submit"
              disabled={detectedCount === 0 || adding}
              className="duo-btn duo-btn-primary w-full"
            >
              {adding
                ? useAiEnrich
                  ? 'AI sedang melengkapi arti & contoh...'
                  : 'Menyimpan...'
                : `Simpan ${detectedCount || ''} Kosakata`}
            </button>
            {addFeedback && (
              <div className="whitespace-pre-line border border-duo-line bg-duo-bg p-3 text-xs text-duo-text">
                {addFeedback}
              </div>
            )}
          </form>
        )}

        {/* Quick Starter Deck Strip when user has few cards */}
        {!loading && words.length < 15 && profile.target_lang === 'English' && (
          <div className="mt-4 border border-duo-blue/35 bg-duo-blue/[0.06] p-3.5">
            <div className="text-xs font-semibold tracking-wide text-duo-blue uppercase">
              {advancedMode
                ? 'Starter Deck Siap Pakai (Gratis · 0 Kuota AI)'
                : 'Butuh kata cepat buat mulai latihan?'}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(advancedMode ? STARTER_DECKS : STARTER_DECKS.slice(0, 2)).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={seedingDeck === d.id}
                  onClick={() => void handleSeedDeck(d.id, d.title)}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-duo-line bg-duo-bg px-3 py-1.5 text-xs font-semibold text-duo-text transition hover:border-duo-blue active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5 text-duo-blue" />
                  {seedingDeck === d.id ? 'Memasang...' : `${d.title} (${d.items.length})`}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Word vs Sentence Segmented Tabs + Studied Progress Strip */}
        <div className="mt-4 space-y-2.5">
          <div className="grid grid-cols-3 gap-1 border border-duo-line bg-duo-bg p-1">
            <button
              type="button"
              onClick={() => setKindTab('words')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                kindTab === 'words'
                  ? 'bg-duo-blue/15 text-duo-blue'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Kata &amp; Frasa</span>
              <span className="bg-black/25 px-1.5 py-0.2 font-mono text-[11px] tabular-nums">
                {wordCards.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setKindTab('sentences')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                kindTab === 'sentences'
                  ? 'bg-duo-blue/15 text-duo-blue'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Kalimat</span>
              <span className="bg-black/25 px-1.5 py-0.2 font-mono text-[11px] tabular-nums">
                {sentenceCards.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setKindTab('all')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                kindTab === 'all'
                  ? 'bg-duo-card text-duo-text'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <span>Semua</span>
              <span className="bg-black/25 px-1.5 py-0.2 font-mono text-[11px] tabular-nums">
                {words.length}
              </span>
            </button>
          </div>

          {!loading && words.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-duo-line bg-duo-card-sub px-3.5 py-2 text-xs text-duo-muted">
              {kindTab === 'words' ? (
                <>
                  <span>
                    Dipelajari:{' '}
                    <b className="text-duo-text tabular-nums">
                      {wordCards.length} kata
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    Sudah diulang:{' '}
                    <b className="text-duo-blue tabular-nums">
                      {studiedStats.wordsReviewed}
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    Hafal kuat:{' '}
                    <b className="text-duo-green tabular-nums">
                      {studiedStats.wordsMastered}
                    </b>
                  </span>
                </>
              ) : kindTab === 'sentences' ? (
                <>
                  <span>
                    Tersimpan:{' '}
                    <b className="text-duo-text tabular-nums">
                      {sentenceCards.length} kalimat
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    Sudah diulang:{' '}
                    <b className="text-duo-blue tabular-nums">
                      {studiedStats.sentencesReviewed}
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    Hafal kuat:{' '}
                    <b className="text-duo-green tabular-nums">
                      {studiedStats.sentencesMastered}
                    </b>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    Total:{' '}
                    <b className="text-duo-text tabular-nums">
                      {words.length} kartu
                    </b>
                  </span>
                  <span>·</span>
                  <span>
                    <b className="text-duo-green tabular-nums">
                      {wordCards.length}
                    </b>{' '}
                    kata &amp; frasa
                  </span>
                  <span>·</span>
                  <span>
                    <b className="text-duo-blue tabular-nums">
                      {sentenceCards.length}
                    </b>{' '}
                    kalimat
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <VocabFilterBar
          search={search}
          onSearchChange={setSearch}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          sourceFilter={sourceFilter}
          onSourceFilterChange={setSourceFilter}
          filteredCount={filteredWords.length}
          totalCount={tabBaseCards.length}
        />
      </div>

      <VocabList
        words={filteredWords}
        targetLang={profile.target_lang}
        loading={loading}
        hasAnyWords={tabBaseCards.length > 0}
        activeTab={kindTab}
        advancedMode={advancedMode}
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

      <WordMatchModal
        open={wordMatchOpen}
        targetLang={profile.target_lang}
        cards={matchPoolCards}
        title={
          kindTab === 'words' &&
          filteredWords.length >= 3 &&
          filteredWords.length < wordCards.length
            ? `Filter Kata (${filteredWords.length} kata)`
            : 'Kata & Frasa'
        }
        onClose={() => setWordMatchOpen(false)}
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
