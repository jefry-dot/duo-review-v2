'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  ScrollText,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  playSoundFx,
  speakBrowser,
  speakBrowserAsync,
  stopBrowserSpeech,
} from '@/lib/audio-fx';
import type { TranslateChatMessage } from '@/types/database';

export interface DialogScriptLine {
  id: string;
  speaker: 'user' | 'partner';
  english: string;
  indonesian: string;
  grammarTag?: string;
  notes?: string;
  ipa?: string;
}

interface DialogScriptModalProps {
  open: boolean;
  initialTab?: 'script' | 'practice';
  title: string;
  messages: TranslateChatMessage[];
  targetLang: string;
  savedSet: Set<string>;
  savingKey: string | null;
  onSaveLine: (payload: {
    word: string;
    meaning: string;
    ipa?: string;
    example?: string;
    exampleTranslation?: string;
    notes?: string;
    grammarTag?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function DialogScriptModal(props: DialogScriptModalProps) {
  if (!props.open) return null;
  return <DialogScriptModalContent {...props} />;
}

function DialogScriptModalContent({
  initialTab = 'script',
  title,
  messages,
  targetLang,
  savedSet,
  savingKey,
  onSaveLine,
  onClose,
}: DialogScriptModalProps) {
  const [tab, setTab] = useState<'script' | 'practice'>(initialTab);
  const [showIndo, setShowIndo] = useState(true);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  // Interactive step-by-step practice state
  const [stepIdx, setStepIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [shadowingMode, setShadowingMode] = useState(false);
  const [practiceDone, setPracticeDone] = useState(false);

  const lines = useMemo<DialogScriptLine[]>(() => {
    const out: DialogScriptLine[] = [];
    for (const msg of messages) {
      if (msg.role !== 'assistant' || !msg.reply) continue;
      const r = msg.reply;
      const chosenEn = (r.selectedEnglish || r.naturalEnglish || '').trim();
      const matchedVar = r.variations.find(
        (v) => v.english.trim().toLowerCase() === chosenEn.toLowerCase()
      );
      const chosenId =
        matchedVar?.indonesian?.trim() || r.indonesianMeaning || '';

      if (chosenEn) {
        out.push({
          id: `${msg.id}-user`,
          speaker: 'user',
          english: chosenEn,
          indonesian: chosenId,
          grammarTag: r.grammarTag,
          notes: r.shortNote,
          ipa: chosenEn === r.naturalEnglish ? r.ipa : '',
        });
      }

      if (r.partnerReply?.english?.trim()) {
        out.push({
          id: `${msg.id}-partner`,
          speaker: 'partner',
          english: r.partnerReply.english.trim(),
          indonesian: r.partnerReply.indonesian?.trim() || '',
          grammarTag: r.grammarTag || 'Daily Conversation',
          notes: `Balasan dialog (${title})`,
        });
      }
    }
    return out;
  }, [messages, title]);

  // Tab 1: Effect-driven sequential 2-voice playback
  useEffect(() => {
    if (tab !== 'script' || playingIdx === null) return;
    const currentLine = lines[playingIdx];
    if (!currentLine) return;

    let cancelled = false;
    document
      .getElementById(`dialog-script-line-${playingIdx}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    void (async () => {
      await speakBrowserAsync(currentLine.english, targetLang, {
        speaker: currentLine.speaker,
        rate: 0.93,
      });
      if (cancelled) return;
      await new Promise((r) => setTimeout(r, 320));
      if (cancelled) return;
      setPlayingIdx((curr) => {
        if (curr === null) return null;
        return curr + 1 < lines.length ? curr + 1 : null;
      });
    })();

    return () => {
      cancelled = true;
      stopBrowserSpeech();
    };
  }, [tab, playingIdx, lines, targetLang]);

  // Tab 2: Auto-speak Partner AI line when stepping onto Partner's turn
  useEffect(() => {
    if (tab !== 'practice' || practiceDone) return;
    const current = lines[stepIdx];
    if (!current || current.speaker !== 'partner') return;

    void speakBrowserAsync(current.english, targetLang, {
      speaker: 'partner',
      rate: 0.93,
    });

    return () => {
      stopBrowserSpeech();
    };
  }, [tab, practiceDone, stepIdx, lines, targetLang]);

  const isPlayingAll = playingIdx !== null;

  const handleSwitchTab = (next: 'script' | 'practice') => {
    stopBrowserSpeech();
    setPlayingIdx(null);
    setTab(next);
  };

  const handleTogglePlayAll = () => {
    if (isPlayingAll) {
      stopBrowserSpeech();
      setPlayingIdx(null);
      return;
    }
    if (lines.length === 0) return;
    setPlayingIdx(0);
  };

  const handleSpeakSingle = (text: string, speaker: 'user' | 'partner') => {
    setPlayingIdx(null);
    stopBrowserSpeech();
    void speakBrowserAsync(text, targetLang, { speaker, rate: 0.93 });
  };

  const handleRevealUserLine = () => {
    const current = lines[stepIdx];
    setRevealed(true);
    if (current) {
      speakBrowser(current.english, targetLang, 0.92);
    }
  };

  const handleNextPracticeStep = () => {
    stopBrowserSpeech();
    if (stepIdx + 1 >= lines.length) {
      setPracticeDone(true);
      playSoundFx('complete');
      return;
    }
    setStepIdx((prev) => prev + 1);
    setRevealed(false);
  };

  const handleRestartPractice = () => {
    stopBrowserSpeech();
    setStepIdx(0);
    setRevealed(false);
    setPracticeDone(false);
  };

  const handleCopyScript = async () => {
    if (lines.length === 0) return;
    const text = lines
      .map(
        (line) =>
          `${line.speaker === 'user' ? 'Kamu' : 'Partner'}: ${line.english}`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleClose = () => {
    stopBrowserSpeech();
    setPlayingIdx(null);
    onClose();
  };

  const currentPracticeLine = lines[stepIdx] || null;
  const completedLines = lines.slice(0, stepIdx);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-duo-line bg-duo-card shadow-2xl animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-duo-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold tracking-wider text-duo-green uppercase">
              Dialog 2 Orang · Kamu vs Partner AI
            </div>
            <h2 className="mt-0.5 truncate text-base font-bold text-duo-text">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-duo-line text-duo-muted hover:text-duo-text"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-duo-line bg-duo-card-sub px-4 py-2 sm:px-5">
          <div className="inline-flex rounded-xl border border-duo-line bg-duo-bg p-0.5">
            <button
              type="button"
              onClick={() => handleSwitchTab('practice')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'practice'
                  ? 'bg-duo-green/15 text-duo-green'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>Latihan Percakapan</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('script')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'script'
                  ? 'bg-duo-green/15 text-duo-green'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>Naskah & Dengar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowIndo((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-duo-line bg-duo-bg px-2.5 text-xs font-medium text-duo-muted transition hover:text-duo-text"
          >
            {showIndo ? (
              <Eye className="h-3.5 w-3.5 text-duo-blue" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {showIndo ? 'Arti Indo' : 'Tanpa Indo'}
            </span>
          </button>
        </div>

        {/* TAB 1: LATIHAN PERCAKAPAN (Interactive Step-by-Step Roleplay) */}
        {tab === 'practice' ? (
          <div className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-5">
            {lines.length === 0 ? (
              <div className="py-10 text-center text-xs text-duo-muted">
                Belum ada baris dialog untuk dilatih.
              </div>
            ) : practiceDone ? (
              <div className="my-auto py-8 text-center">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-duo-green/15 text-duo-green">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-lg font-bold text-duo-text">
                  Percakapan Selesai!
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-duo-muted">
                  Mantap! Kamu baru saja melatih seluruh {lines.length} baris dialog 2 orang dari kalimat pilihanmu sendiri.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestartPractice}
                    className="duo-btn duo-btn-primary text-xs"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Ulangi Latihan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('script')}
                    className="duo-btn duo-btn-secondary text-xs"
                  >
                    <ScrollText className="h-4 w-4" />
                    Lihat Naskah
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3.5">
                {/* Progress & Mode Toggle */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-duo-muted tabular-nums">
                    Baris {stepIdx + 1} / {lines.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShadowingMode((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      shadowingMode
                        ? 'border-duo-blue/40 bg-duo-blue/12 text-duo-blue'
                        : 'border-duo-line bg-duo-card-sub text-duo-muted hover:text-duo-text'
                    }`}
                  >
                    {shadowingMode
                      ? 'Mode Baca Langsung (Aktif)'
                      : 'Mode Tebak / Ingat'}
                  </button>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-duo-line">
                  <div
                    className="h-full rounded-full bg-duo-green transition-all duration-300"
                    style={{
                      width: `${Math.round(((stepIdx + 1) / lines.length) * 100)}%`,
                    }}
                  />
                </div>

                {/* Recent Completed Context (last 2 lines) */}
                {completedLines.length > 0 && (
                  <div className="space-y-1.5 rounded-xl border border-duo-line bg-duo-bg/60 p-3">
                    <div className="text-[10px] font-semibold tracking-wider text-duo-muted uppercase">
                      Baris Sebelumnya
                    </div>
                    {completedLines.slice(-2).map((prev) => (
                      <div key={prev.id} className="text-xs text-duo-muted">
                        <span
                          className={`font-semibold ${
                            prev.speaker === 'user'
                              ? 'text-duo-green'
                              : 'text-duo-blue'
                          }`}
                        >
                          {prev.speaker === 'user' ? 'Kamu: ' : 'Partner: '}
                        </span>
                        <span>{prev.english}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Active Turn Card */}
                {currentPracticeLine &&
                  (currentPracticeLine.speaker === 'user' ? (
                    <div className="flex flex-1 flex-col justify-between gap-4 rounded-2xl border border-duo-green/35 bg-[#19221E] p-4 sm:p-5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold tracking-wider text-duo-green uppercase">
                            Giliran Kamu · Ucapkan dalam Bahasa Inggris
                          </span>
                        </div>

                        <div className="rounded-xl border border-duo-line bg-duo-bg/70 px-3.5 py-3">
                          <div className="text-[10px] font-semibold tracking-wider text-duo-muted uppercase">
                            Maksud yang mau kamu bilang
                          </div>
                          <p className="mt-1 text-sm font-semibold text-duo-text">
                            “{currentPracticeLine.indonesian || currentPracticeLine.english}”
                          </p>
                        </div>

                        {revealed || shadowingMode ? (
                          <div className="rounded-xl border border-duo-green/40 bg-duo-green/10 px-3.5 py-3 animate-fade-in">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-[10px] font-semibold tracking-wider text-duo-green uppercase">
                                  Kalimat Pilihanmu
                                </div>
                                <p className="mt-1 text-base font-bold leading-snug text-duo-text">
                                  {currentPracticeLine.english}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSpeakSingle(
                                    currentPracticeLine.english,
                                    'user'
                                  )
                                }
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-duo-line bg-duo-bg text-duo-green"
                                title="Dengar pelafalan"
                                aria-label="Dengar pelafalan"
                              >
                                <Volume2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-dashed border-duo-line bg-duo-bg/40 px-3.5 py-4 text-center text-xs text-duo-muted">
                            Coba ucapkan dulu dengan suara keras dalam Bahasa Inggris, lalu klik tombol di bawah untuk cek & dengar pelafalannya.
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {!revealed && !shadowingMode ? (
                          <button
                            type="button"
                            onClick={handleRevealUserLine}
                            className="duo-btn duo-btn-primary w-full text-xs"
                          >
                            <Volume2 className="h-4 w-4" />
                            Cek & Dengar Kalimatku
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleNextPracticeStep}
                            className="duo-btn duo-btn-primary w-full text-xs"
                          >
                            <span>
                              {stepIdx + 1 >= lines.length
                                ? 'Selesai Latihan'
                                : 'Lanjut ke Partner AI'}
                            </span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col justify-between gap-4 rounded-2xl border border-duo-blue/35 bg-[#181D25] p-4 sm:p-5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold tracking-wider text-duo-blue uppercase">
                            Partner AI Membalas
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleSpeakSingle(
                                currentPracticeLine.english,
                                'partner'
                              )
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-duo-line bg-duo-bg px-2.5 text-xs font-medium text-duo-blue hover:border-duo-blue/60"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            <span>Putar Ulang</span>
                          </button>
                        </div>

                        <p className="text-base font-semibold leading-relaxed text-duo-text sm:text-[17px]">
                          {currentPracticeLine.english}
                        </p>

                        {showIndo && currentPracticeLine.indonesian && (
                          <p className="text-xs leading-relaxed text-duo-muted">
                            {currentPracticeLine.indonesian}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleNextPracticeStep}
                        className="duo-btn duo-btn-primary w-full text-xs"
                      >
                        <span>
                          {stepIdx + 1 >= lines.length
                            ? 'Selesai Latihan'
                            : 'Giliran Kamu Balas'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ) : (
          /* TAB 2: NASKAH & DENGAR (Full Script + 2-Voice Autoplay) */
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-duo-line bg-duo-card px-4 py-2.5 sm:px-5">
              <button
                type="button"
                disabled={lines.length === 0}
                onClick={handleTogglePlayAll}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  isPlayingAll
                    ? 'border border-duo-red/40 bg-duo-red/12 text-duo-red'
                    : 'bg-duo-green text-white hover:bg-duo-green-dark'
                }`}
              >
                {isPlayingAll ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Berhenti</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Putar Dialog (2 Suara)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={lines.length === 0}
                onClick={() => void handleCopyScript()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-duo-line bg-duo-card-sub px-2.5 text-xs font-medium text-duo-muted transition hover:text-duo-text"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-duo-green" />
                    <span className="text-duo-green">Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin Naskah</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {lines.length === 0 ? (
                <div className="py-10 text-center text-xs text-duo-muted">
                  Belum ada baris dialog di percakapan ini.
                </div>
              ) : (
                lines.map((line, idx) => {
                  const isUser = line.speaker === 'user';
                  const isSpeaking = playingIdx === idx;
                  const key = line.english.trim().toLowerCase();
                  const isSaved = savedSet.has(key);
                  const isSaving = savingKey === key;

                  return (
                    <div
                      key={line.id}
                      id={`dialog-script-line-${idx}`}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`w-full max-w-[90%] rounded-2xl border px-3.5 py-3 transition ${
                          isSpeaking
                            ? 'border-duo-green bg-duo-green/10 ring-1 ring-duo-green/40'
                            : isUser
                              ? 'border-duo-green/25 bg-[#1D2522]'
                              : 'border-duo-line bg-duo-card-sub'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-semibold tracking-wider uppercase ${
                              isUser ? 'text-duo-green' : 'text-duo-blue'
                            }`}
                          >
                            {isUser ? 'Kamu' : 'Partner AI'}
                          </span>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleSpeakSingle(line.english, line.speaker)
                              }
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-duo-line bg-duo-bg/70 text-duo-muted hover:text-duo-blue"
                              title="Dengar baris ini"
                              aria-label="Dengar baris ini"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isSaved || isSaving}
                              onClick={() =>
                                void onSaveLine({
                                  word: line.english,
                                  meaning: line.indonesian || line.english,
                                  ipa: line.ipa,
                                  example: line.english,
                                  exampleTranslation: line.indonesian,
                                  notes: line.notes,
                                  grammarTag: line.grammarTag,
                                })
                              }
                              className={`inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[10px] font-semibold transition ${
                                isSaved
                                  ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                                  : 'border-duo-line bg-duo-bg/70 text-duo-muted hover:border-duo-green/50 hover:text-duo-text'
                              }`}
                              title="Simpan ke daftar Ulang"
                            >
                              {isSaved ? (
                                <BookmarkCheck className="h-3 w-3" />
                              ) : (
                                <BookmarkPlus className="h-3 w-3" />
                              )}
                              <span>{isSaved ? 'Disimpan' : 'Simpan'}</span>
                            </button>
                          </div>
                        </div>

                        <p className="mt-1.5 text-sm font-medium leading-snug text-duo-text">
                          {line.english}
                        </p>

                        {showIndo && line.indonesian && (
                          <p className="mt-1 text-xs leading-relaxed text-duo-muted">
                            {line.indonesian}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
