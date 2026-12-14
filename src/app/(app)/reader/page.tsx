'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  Check,
  FilePlus2,
  Highlighter,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import {
  getCardStatus,
  InteractiveText,
  lookupVocabCard,
  type ClickedTokenPayload,
} from '@/components/reader/InteractiveText';
import { CURATED_PASSAGES } from '@/lib/curriculum/curated-passages';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import {
  CEFR_LEVELS,
  todayDateString,
  type CefrLevel,
  type ReaderLookupResult,
  type ReadingPassageRow,
  type VocabCard,
} from '@/types/database';

type ReaderTab = 'curated' | 'custom';

export default function MicroReaderPage() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [tab, setTab] = useState<ReaderTab>('curated');
  const [selectedCuratedId, setSelectedCuratedId] = useState(
    CURATED_PASSAGES[0].id
  );
  const [savedPassages, setSavedPassages] = useState<ReadingPassageRow[]>([]);
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);

  // Paste & Read editor state
  const [customTitle, setCustomTitle] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [customLevel, setCustomLevel] = useState<CefrLevel>(profile.cefr_level);
  const [savingPassage, setSavingPassage] = useState(false);

  // Reader display preferences
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [highlightEnabled, setHighlightEnabled] = useState(true);

  // User vocab map for instant token status highlighting
  const [vocabCards, setVocabCards] = useState<VocabCard[]>([]);

  // Active word lookup drawer/panel state
  const [selectedToken, setSelectedToken] =
    useState<ClickedTokenPayload | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<ReaderLookupResult | null>(
    null
  );
  const [lookupError, setLookupError] = useState('');
  const [savingWord, setSavingWord] = useState(false);
  const lookupReqRef = useRef(0);
  const lookupAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      lookupAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`, {
        cache: 'no-store',
      }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/reader/passages', { cache: 'no-store' }).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(
        ([vocabData, passageData]: [
          { words?: VocabCard[] } | null,
          { passages?: ReadingPassageRow[] } | null,
        ]) => {
          if (!active) return;
          if (vocabData?.words) setVocabCards(vocabData.words);
          if (passageData?.passages) setSavedPassages(passageData.passages);
        }
      )
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [profile.target_lang]);

  const vocabMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of vocabCards) {
      const k = String(c.word || '').trim().toLowerCase();
      if (k) map.set(k, c);
    }
    return map;
  }, [vocabCards]);

  // Active passage being read
  const activePassage = useMemo(() => {
    if (tab === 'curated') {
      const found =
        CURATED_PASSAGES.find((p) => p.id === selectedCuratedId) ||
        CURATED_PASSAGES[0];
      return {
        title: found.title,
        level: found.level,
        badge: found.category,
        sourceNote: found.sourceNote,
        body: found.body,
      };
    }
    if (selectedCustomId) {
      const found = savedPassages.find((p) => p.id === selectedCustomId);
      if (found) {
        return {
          title: found.title,
          level: found.level,
          badge: 'Tersimpan',
          sourceNote: found.source_note || 'Teks Pribadi',
          body: found.body,
        };
      }
    }
    return {
      title: customTitle.trim() || 'Teks Tempelan Sementara',
      level: customLevel,
      badge: 'Draft Tempel',
      sourceNote: 'Paste & Read langsung',
      body: customBody,
    };
  }, [
    tab,
    selectedCuratedId,
    selectedCustomId,
    savedPassages,
    customTitle,
    customBody,
    customLevel,
  ]);

  // Deterministic vocabulary coverage stats for current passage
  const coverageStats = useMemo(() => {
    const words =
      activePassage.body
        .match(/[A-Za-z][A-Za-z'-]*[A-Za-z]|[A-Za-z]/g)
        ?.map((w) => w.toLowerCase().replace(/^'+|'+$/g, ''))
        .filter((w) => w.length >= 2) || [];
    const unique = Array.from(new Set(words));
    let mastered = 0;
    let learning = 0;
    let struggling = 0;
    let fresh = 0;

    for (const w of unique) {
      const st = getCardStatus(lookupVocabCard(w, vocabMap));
      if (st === 'mastered') mastered++;
      else if (st === 'learning') learning++;
      else if (st === 'struggling') struggling++;
      else fresh++;
    }
    const savedTotal = mastered + learning + struggling;
    const pct = unique.length
      ? Math.round((savedTotal / unique.length) * 100)
      : 0;
    return {
      uniqueCount: unique.length,
      mastered,
      learning,
      struggling,
      fresh,
      coveragePct: pct,
    };
  }, [activePassage.body, vocabMap]);

  const clearSelection = () => {
    lookupAbortRef.current?.abort();
    lookupReqRef.current += 1;
    setSelectedToken(null);
    setLookupResult(null);
    setLookupError('');
    setLookupLoading(false);
  };

  const runLookup = async (
    payload: ClickedTokenPayload,
    forceFresh = false
  ) => {
    lookupAbortRef.current?.abort();
    const controller = new AbortController();
    lookupAbortRef.current = controller;

    const reqId = ++lookupReqRef.current;
    setLookupLoading(true);
    setLookupError('');
    try {
      const res = await fetch('/api/reader/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: payload.word,
          sentence: payload.sentence,
          targetLang: profile.target_lang,
          forceFresh,
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (reqId !== lookupReqRef.current) return;
      if (!res.ok || !data.result) {
        setLookupError(data.error || 'Gagal mencari arti kata.');
        return;
      }
      setLookupResult(data.result as ReaderLookupResult);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId === lookupReqRef.current) {
        setLookupError('Gagal menghubungi layanan kamus.');
      }
    } finally {
      if (reqId === lookupReqRef.current) {
        setLookupLoading(false);
      }
    }
  };

  const handleSelectWord = async (payload: ClickedTokenPayload) => {
    setSelectedToken(payload);
    setLookupError('');
    setLookupResult(null);

    // Zero-AI instant lookup when the word is already in the user's /vocab deck!
    if (payload.existingCard) {
      lookupAbortRef.current?.abort();
      lookupReqRef.current += 1;
      setLookupLoading(false);
      setLookupResult({
        word: payload.word,
        wordNormalized: payload.normalized,
        lemma: payload.existingCard.word,
        pos: payload.existingCard.grammar_tag || '',
        ipa: payload.existingCard.ipa_phonetics || '',
        meaningId: payload.existingCard.meaning,
        contextualMeaning: payload.existingCard.example
          ? `Contoh di kartumu: “${payload.existingCard.example}”`
          : '',
        sentenceTranslation: payload.existingCard.example_translation || '',
        notes: payload.existingCard.notes || '',
        cached: true,
      });
      return;
    }

    await runLookup(payload, false);
  };

  const handleMineToSm2 = async () => {
    if (!selectedToken || !lookupResult || savingWord) return;
    setSavingWord(true);
    try {
      const wordToSave = lookupResult.lemma || lookupResult.word;
      const notesParts = [
        lookupResult.pos ? lookupResult.pos : '',
        lookupResult.notes || lookupResult.contextualMeaning,
      ].filter(Boolean);

      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          targetLang: profile.target_lang,
          unit: `Reader: ${activePassage.title.slice(0, 48)}`,
          source_module: 'reader',
          grammar_tag: lookupResult.pos || 'Reading Vocab',
          useAI: false,
          date: todayDateString(),
          items: [
            {
              word: wordToSave,
              meaning: lookupResult.meaningId,
              ipa_phonetics: lookupResult.ipa || '',
              example: selectedToken.sentence,
              exampleTranslation: lookupResult.sentenceTranslation || '',
              notes: notesParts.join(' • '),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan kartu ke SM-2.');
        return;
      }

      playSoundFx('correct');
      toast(
        (data.added ?? 0) > 0
          ? `✅ "${wordToSave}" + kalimat aslinya tersimpan ke SM-2!`
          : `"${wordToSave}" sudah ada di daftar SM-2 Review.`
      );

      // Refresh local vocab cards so highlights update immediately
      const vocabRes = await fetch(
        `/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`,
        { cache: 'no-store' }
      );
      if (vocabRes.ok) {
        const vd = (await vocabRes.json()) as { words?: VocabCard[] };
        if (vd.words) {
          setVocabCards(vd.words);
          const updatedMap = new Map<string, VocabCard>();
          for (const c of vd.words) {
            updatedMap.set(c.word.toLowerCase(), c);
          }
          setSelectedToken((prev) =>
            prev
              ? {
                  ...prev,
                  existingCard:
                    lookupVocabCard(prev.normalized, updatedMap) ||
                    lookupVocabCard(wordToSave.toLowerCase(), updatedMap),
                }
              : null
          );
        }
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setSavingWord(false);
    }
  };

  const handleSaveCustomPassage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || customBody.trim().length < 20) {
      toast('Isi judul dan minimal 20 karakter teks Bahasa Inggris.');
      return;
    }
    setSavingPassage(true);
    try {
      const res = await fetch('/api/reader/passages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle.trim(),
          body: customBody.trim(),
          level: customLevel,
          source_note: 'Teks Pribadi',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.passage) {
        toast(data.error || 'Gagal menyimpan bacaan.');
        return;
      }
      const created = data.passage as ReadingPassageRow;
      setSavedPassages((prev) => [created, ...prev]);
      setSelectedCustomId(created.id);
      toast('Bacaan pribadi tersimpan di Supabase! ✅');
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setSavingPassage(false);
    }
  };

  const handleDeletePassage = async (id: string) => {
    try {
      const res = await fetch(
        `/api/reader/passages?id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setSavedPassages((prev) => prev.filter((p) => p.id !== id));
        if (selectedCustomId === id) setSelectedCustomId(null);
        toast('Bacaan dihapus.');
      }
    } catch {
      toast('Gagal menghapus bacaan.');
    }
  };

  const alreadyInVocab = Boolean(
    selectedToken &&
      (selectedToken.existingCard ||
        (lookupResult?.lemma &&
          lookupVocabCard(lookupResult.lemma.toLowerCase(), vocabMap)))
  );

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header & Mode Tabs */}
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-black text-duo-text">
              <BookOpen className="h-5 w-5 text-duo-blue" />
              Contextual Micro-Reader &amp; Sentence Mining
            </h1>
            <p className="mt-1 text-xs text-duo-muted">
              Klik kata mana saja untuk melihat arti kontekstual + IPA (cache-first, hemat kuota AI) lalu simpan beserta kalimat aslinya ke SM-2 Review!
            </p>
          </div>

          <div className="flex rounded-xl border border-duo-line bg-duo-bg p-1 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => {
                setTab('curated');
                clearSelection();
              }}
              className={`rounded-lg px-3 py-1.5 transition ${
                tab === 'curated'
                  ? 'bg-duo-blue text-white'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              📚 Kurasi ({CURATED_PASSAGES.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('custom');
                clearSelection();
              }}
              className={`rounded-lg px-3 py-1.5 transition ${
                tab === 'custom'
                  ? 'bg-duo-blue text-white'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              📋 Tempel Teks ({savedPassages.length})
            </button>
          </div>
        </div>

        {/* Curated Passage Picker */}
        {tab === 'curated' && (
          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
            {CURATED_PASSAGES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedCuratedId(p.id);
                  clearSelection();
                }}
                className={`shrink-0 rounded-xl border-2 px-3 py-2 text-left transition ${
                  selectedCuratedId === p.id
                    ? 'border-duo-blue bg-duo-blue/15 text-duo-text'
                    : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
                }`}
              >
                <div className="text-[10px] font-black text-duo-blue uppercase">
                  {p.level} · {p.category}
                </div>
                <div className="text-xs font-extrabold">{p.title}</div>
              </button>
            ))}
          </div>
        )}

        {/* Custom Paste & Saved Passages Panel */}
        {tab === 'custom' && (
          <div className="mt-4 space-y-3">
            {savedPassages.length > 0 && (
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomId(null);
                    clearSelection();
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold ${
                    selectedCustomId === null
                      ? 'border-duo-green bg-duo-green/15 text-duo-green'
                      : 'border-duo-line bg-duo-bg text-duo-muted'
                  }`}
                >
                  <FilePlus2 className="h-3.5 w-3.5" /> Teks Baru
                </button>
                {savedPassages.map((sp) => (
                  <div
                    key={sp.id}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold ${
                      selectedCustomId === sp.id
                        ? 'border-duo-blue bg-duo-blue/15 text-duo-text'
                        : 'border-duo-line bg-duo-bg text-duo-muted'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomId(sp.id);
                        clearSelection();
                      }}
                    >
                      [{sp.level}] {sp.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePassage(sp.id)}
                      title="Hapus bacaan"
                      className="text-duo-muted hover:text-duo-red"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {selectedCustomId === null && (
              <form
                onSubmit={handleSaveCustomPassage}
                className="duo-card-sub space-y-2.5 p-4"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Judul artikel / email / jurnal..."
                    className="duo-input text-sm sm:col-span-2"
                  />
                  <select
                    value={customLevel}
                    onChange={(e) =>
                      setCustomLevel(e.target.value as CefrLevel)
                    }
                    className="duo-input text-sm"
                  >
                    {CEFR_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        Level {l}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={4}
                  value={customBody}
                  onChange={(e) => setCustomBody(e.target.value)}
                  placeholder="Tempel paragraf Bahasa Inggris di sini (langsung bisa diklik kata per kata di bawah, atau klik Simpan untuk arsip)..."
                  className="duo-input text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPassage || customBody.trim().length < 20}
                    className="duo-btn duo-btn-primary text-xs"
                  >
                    {savingPassage ? 'Menyimpan...' : 'Simpan Bacaan ke Library'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Main Split Workspace: Reading Canvas (Left) + Lookup & Mining Card (Right) */}
      <div className={`grid grid-cols-1 gap-4 lg:grid-cols-12 ${selectedToken ? 'pb-64 lg:pb-0' : ''}`}>
        {/* Reading Canvas */}
        <div className="duo-card space-y-4 p-5 sm:p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-duo-line pb-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-black text-duo-blue uppercase">
                <span>{activePassage.level}</span>
                <span>·</span>
                <span>{activePassage.badge}</span>
              </div>
              <h2 className="mt-0.5 text-lg font-black text-duo-text">
                {activePassage.title}
              </h2>
              <div className="text-[11px] text-duo-muted">
                {activePassage.sourceNote}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHighlightEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-extrabold ${
                  highlightEnabled
                    ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                    : 'border-duo-line bg-duo-bg text-duo-muted'
                }`}
                title="Tampilkan/sembunyikan warna status SM-2"
              >
                <Highlighter className="h-3.5 w-3.5" />
                {highlightEnabled ? 'Highlight ON' : 'OFF'}
              </button>

              <div className="flex rounded-lg border border-duo-line bg-duo-bg p-0.5 text-[11px] font-black">
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setFontSize(sz)}
                    className={`rounded px-2 py-1 uppercase ${
                      fontSize === sz
                        ? 'bg-duo-card text-duo-text'
                        : 'text-duo-muted'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Vocabulary Coverage Strip */}
          {coverageStats.uniqueCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-duo-line bg-duo-card-sub px-3.5 py-2 text-[11px] font-bold">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-duo-text">
                  {coverageStats.uniqueCount} kata unik
                </span>
                <span className="text-duo-green">
                  ● {coverageStats.mastered} Hafal
                </span>
                <span className="text-duo-blue">
                  ● {coverageStats.learning} Belajar
                </span>
                {coverageStats.struggling > 0 && (
                  <span className="text-duo-red">
                    ● {coverageStats.struggling} Sering Salah
                  </span>
                )}
                <span className="text-duo-muted">
                  ● {coverageStats.fresh} Baru
                </span>
              </div>
              <span className="text-duo-blue">
                Di /vocab: {coverageStats.coveragePct}%
              </span>
            </div>
          )}

          <InteractiveText
            body={activePassage.body}
            targetLang={profile.target_lang}
            vocabMap={vocabMap}
            selectedNormalized={selectedToken?.normalized || null}
            highlightEnabled={highlightEnabled}
            fontSize={fontSize}
            onSelectWord={(payload) => void handleSelectWord(payload)}
          />
        </div>

        {/* Sticky Word Lookup & Sentence Mining Inspector (Bottom Sheet on mobile when active) */}
        <div className="lg:col-span-4">
          <div
            className={`duo-card space-y-4 p-5 lg:sticky lg:top-[76px] ${
              selectedToken
                ? 'fixed right-3 bottom-3 left-3 z-[70] max-h-[58dvh] overflow-y-auto border-duo-blue/60 shadow-2xl lg:static lg:z-auto lg:max-h-none lg:overflow-visible lg:border-duo-line lg:shadow-none'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-duo-line pb-2.5">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-duo-text">
                <Sparkles className="h-4 w-4 text-duo-yellow" />
                Kamus Kontekstual &amp; Mining
              </h3>
              <div className="flex items-center gap-1.5">
                {lookupResult && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-black ${
                      lookupResult.cached
                        ? 'bg-duo-green/15 text-duo-green'
                        : 'bg-duo-blue/15 text-duo-blue'
                    }`}
                  >
                    {lookupResult.cached ? '⚡ Cache (0 AI)' : '✨ AI + Cached'}
                  </span>
                )}
                {selectedToken && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    aria-label="Tutup panel kamus"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-duo-line text-duo-muted hover:text-duo-text lg:hidden"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {!selectedToken ? (
              <div className="py-8 text-center text-xs leading-relaxed text-duo-muted">
                Ketuk <b>kata apa saja</b> di bacaan sebelah kiri untuk melihat
                arti Bahasa Indonesia, fonetik IPA, dan menyimpannya ke jadwal
                SM-2 lengkap dengan kalimat aslinya.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Selected Word Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xl font-black text-duo-text">
                      {lookupResult?.lemma || selectedToken.word}
                    </div>
                    {lookupResult?.lemma &&
                      lookupResult.lemma.toLowerCase() !==
                        selectedToken.word.toLowerCase() && (
                        <div className="text-[11px] text-duo-muted">
                          Bentuk di teks: “{selectedToken.word}”
                        </div>
                      )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      speakBrowser(
                        lookupResult?.lemma || selectedToken.word,
                        profile.target_lang
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-duo-blue px-2.5 py-1.5 text-xs font-extrabold text-white active:scale-95"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Dengar
                  </button>
                </div>

                {/* Existing SM-2 Card Info if already saved */}
                {selectedToken.existingCard && (
                  <div className="rounded-xl border border-duo-blue/40 bg-duo-blue/10 p-3 text-xs">
                    <div className="font-black text-duo-blue">
                      📚 Sudah ada di Kosakatamu
                    </div>
                    <div className="mt-0.5 text-duo-text">
                      <b>{selectedToken.existingCard.word}</b> ={' '}
                      {selectedToken.existingCard.meaning}
                    </div>
                    <div className="mt-0.5 text-[11px] text-duo-muted">
                      Interval: {selectedToken.existingCard.interval_days}h ·
                      Lapses: {selectedToken.existingCard.lapses}x
                    </div>
                  </div>
                )}

                {lookupLoading && (
                  <div className="py-6 text-center">
                    <div className="mx-auto mb-2 h-6 w-6 animate-spin rounded-full border-4 border-duo-line border-t-duo-blue" />
                    <p className="text-xs font-bold text-duo-muted">
                      Mengecek dictionary cache...
                    </p>
                  </div>
                )}

                {lookupError && (
                  <div className="rounded-xl border border-duo-red/40 bg-duo-red/10 p-3 text-xs text-duo-red">
                    {lookupError}
                  </div>
                )}

                {lookupResult && (
                  <div className="space-y-3 animate-fade-in">
                    <div className="flex flex-wrap items-center gap-2">
                      {lookupResult.ipa && (
                        <span className="rounded-md bg-duo-bg px-2 py-0.5 font-mono text-xs text-duo-blue">
                          {lookupResult.ipa}
                        </span>
                      )}
                      {lookupResult.pos && (
                        <span className="rounded-md border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[11px] font-bold text-duo-muted">
                          {lookupResult.pos}
                        </span>
                      )}
                    </div>

                    <div className="text-base font-black text-duo-green">
                      = {lookupResult.meaningId}
                    </div>

                    {lookupResult.contextualMeaning && (
                      <p className="text-xs leading-relaxed text-duo-text/90">
                        💡 {lookupResult.contextualMeaning}
                      </p>
                    )}

                    {lookupResult.notes && (
                      <div className="rounded-xl border border-duo-yellow/35 bg-duo-yellow/10 px-3 py-2 text-xs font-bold text-duo-yellow">
                        📌 {lookupResult.notes}
                      </div>
                    )}

                    {/* Mined Context Sentence */}
                    <div className="rounded-xl border border-duo-line bg-duo-bg p-3 text-xs space-y-1">
                      <div className="font-extrabold text-duo-muted uppercase">
                        Kalimat Konteks (Ikut Tersimpan)
                      </div>
                      <p className="italic leading-relaxed text-duo-text">
                        “{selectedToken.sentence}”
                      </p>
                      {lookupResult.sentenceTranslation && (
                        <p className="text-duo-muted">
                          {lookupResult.sentenceTranslation}
                        </p>
                      )}
                    </div>

                    {lookupResult.cached && !lookupLoading && (
                      <button
                        type="button"
                        onClick={() => void runLookup(selectedToken, true)}
                        className="w-full rounded-xl border border-duo-line bg-duo-card-sub px-3 py-2 text-[11px] font-extrabold text-duo-blue transition hover:border-duo-blue"
                      >
                        ✨ Analisis Nuansa Konteks Kalimat Ini (AI)
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingWord || alreadyInVocab}
                      onClick={() => void handleMineToSm2()}
                      className="duo-btn duo-btn-primary w-full text-xs"
                    >
                      {alreadyInVocab ? (
                        <>
                          <Check className="h-4 w-4" /> Sudah di SM-2 Review
                        </>
                      ) : savingWord ? (
                        'Menyimpan ke SM-2...'
                      ) : (
                        <>
                          <BookmarkPlus className="h-4 w-4" /> Simpan Kata +
                          Kalimat ke SM-2
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
