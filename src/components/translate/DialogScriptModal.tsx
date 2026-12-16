'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Headphones,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ScrollText,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import {
  SmartAudioButton,
  SmartAudioPlayerBar,
} from '@/components/ui/SmartAudioButton';
import { useGeminiLiveSession } from '@/hooks/useGeminiLiveSession';
import {
  getAlternateTtsVoice,
  getPreferredTtsVoice,
  prefetchSmartAudio,
  stopAllSmartAudio,
  type SmartAudioSpeaker,
  type SmartAudioTurn,
} from '@/lib/audio-fx';
import {
  formatStudyDuration,
  type TranslateChatMessage,
} from '@/types/database';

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
  initialTab = 'practice',
  title,
  messages,
  targetLang,
  savedSet,
  savingKey,
  onSaveLine,
  onClose,
}: DialogScriptModalProps) {
  const { ttsVoicePref } = useAppContext();
  const { toast } = useToast();
  const partnerVoice = getPreferredTtsVoice(ttsVoicePref);
  const userVoice = getAlternateTtsVoice(ttsVoicePref);

  const [tab, setTab] = useState<'script' | 'practice'>(initialTab);
  const [showIndo, setShowIndo] = useState(true);
  const [copied, setCopied] = useState(false);

  // Teleprompter / Cue card state during Live Voice Call
  const [cueIdx, setCueIdx] = useState(0);
  const [readMode, setReadMode] = useState(false); // false = Mode Ingat (Indo only), true = Mode Baca (tampil Inggris)
  const [peekedCueIdx, setPeekedCueIdx] = useState<number | null>(null);
  const subtitleEndRef = useRef<HTMLDivElement | null>(null);

  const live = useGeminiLiveSession({
    targetLang,
    onNotify: toast,
  });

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

  // User's own beats for the teleprompter cue card
  const userCues = useMemo(() => {
    const cues: Array<{
      id: string;
      english: string;
      indonesian: string;
      partnerReply?: string;
    }> = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.speaker !== 'user') continue;
      const nextLine = lines[i + 1];
      cues.push({
        id: line.id,
        english: line.english,
        indonesian: line.indonesian,
        partnerReply:
          nextLine?.speaker === 'partner' ? nextLine.english : undefined,
      });
    }
    return cues;
  }, [lines]);

  const safeCueIdx = Math.min(cueIdx, Math.max(0, userCues.length - 1));
  const currentCue = userCues[safeCueIdx] || null;
  const showEnglishCue = readMode || peekedCueIdx === safeCueIdx;

  // Multi-speaker turns & dynamic speaker mapping for Tab 2 (Naskah & Dengar)
  const multiSpeakerTurns = useMemo<SmartAudioTurn[]>(
    () =>
      lines.map((line) => ({
        speaker: line.speaker === 'user' ? 'Kamu' : 'Partner',
        text: line.english,
        style:
          line.speaker === 'user'
            ? 'casual, natural conversational English'
            : 'warm, friendly conversational English',
      })),
    [lines]
  );

  const multiSpeakerConfig = useMemo<SmartAudioSpeaker[]>(
    () => [
      { speaker: 'Kamu', voice: userVoice },
      { speaker: 'Partner', voice: partnerVoice },
    ],
    [userVoice, partnerVoice]
  );

  // Prefetch 2-speaker podcast only when Script tab is active; stop SmartAudio on cleanup
  useEffect(() => {
    if (tab === 'script' && multiSpeakerTurns.length > 0) {
      prefetchSmartAudio({
        turns: multiSpeakerTurns,
        speakers: multiSpeakerConfig,
        targetLang,
      });
    }
    return () => {
      stopAllSmartAudio();
    };
  }, [tab, multiSpeakerTurns, multiSpeakerConfig, targetLang]);

  // Auto-scroll live subtitles during voice call
  useEffect(() => {
    subtitleEndRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [live.subtitles]);

  const handleSwitchTab = (next: 'script' | 'practice') => {
    if (next === tab) return;
    stopAllSmartAudio();
    if (live.status !== 'idle') {
      live.disconnectCall();
    }
    setTab(next);
  };

  const handleStartDialogCall = () => {
    if (lines.length === 0) return;
    stopAllSmartAudio();
    void live.startCall('dialog_script', partnerVoice, {
      dialogTitle: title,
      dialogScript: lines.map((line) => ({
        speaker: line.speaker,
        english: line.english,
        indonesian: line.indonesian,
      })),
    });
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
    live.disconnectCall();
    stopAllSmartAudio();
    onClose();
  };

  const micMeterColor =
    live.micLevel > 75
      ? 'bg-duo-yellow'
      : live.micLevel > 15
        ? 'bg-duo-green'
        : 'bg-duo-blue';

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-[640px] flex-col overflow-hidden border border-duo-line bg-duo-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-duo-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold tracking-wider text-duo-blue uppercase">
              Dialog 2 Orang · Kamu vs Partner AI
            </div>
            <h2 className="mt-0.5 truncate text-base font-bold text-duo-text">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-duo-line text-duo-muted transition hover:border-duo-line-2 hover:text-duo-text active:scale-[0.96]"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-duo-line bg-duo-card-sub px-4 py-2 sm:px-5">
          <div className="inline-flex border border-duo-line bg-duo-bg p-0.5">
            <button
              type="button"
              onClick={() => handleSwitchTab('practice')}
              className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                tab === 'practice'
                  ? 'bg-duo-blue/15 text-duo-blue'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              <span>Call Percakapan</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('script')}
              className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                tab === 'script'
                  ? 'bg-duo-blue/15 text-duo-blue'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>Naskah &amp; Dengar</span>
            </button>
          </div>

          {tab === 'script' ? (
            <button
              type="button"
              onClick={() => setShowIndo((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-duo-line bg-duo-bg px-2.5 text-xs font-medium text-duo-muted transition hover:border-duo-line-2 hover:text-duo-text active:scale-[0.98]"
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
          ) : (
            <div className="flex border border-duo-line bg-duo-bg p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => live.setVadMode('auto')}
                className={`rounded-[2px] px-2 py-1 transition active:scale-[0.98] ${
                  live.vadMode === 'auto'
                    ? 'bg-[#75b7c5] text-[#0c1316]'
                    : 'text-duo-muted hover:text-duo-text'
                }`}
              >
                Otomatis
              </button>
              <button
                type="button"
                onClick={() => live.setVadMode('ptt')}
                className={`rounded-[2px] px-2 py-1 transition active:scale-[0.98] ${
                  live.vadMode === 'ptt'
                    ? 'bg-[#75b7c5] text-[#0c1316]'
                    : 'text-duo-muted hover:text-duo-text'
                }`}
              >
                Push-to-Talk
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: CALL PERCAKAPAN (Real-Time Gemini Live 2-Way Voice Call) */}
        {tab === 'practice' ? (
          <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-4 sm:p-5">
            {lines.length === 0 ? (
              <div className="py-10 text-center text-xs text-duo-muted">
                Belum ada baris dialog untuk dilatih.
              </div>
            ) : (
              <>
                {/* Live Call Stage */}
                <div className="border border-duo-line bg-duo-card-sub p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center border-2 transition ${
                          live.status === 'connected'
                            ? live.aiSpeaking
                              ? 'animate-pulse border-duo-green bg-duo-green/15 text-duo-green'
                              : 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                            : 'border-duo-line bg-duo-bg text-duo-muted'
                        }`}
                      >
                        {live.status === 'connected' ? (
                          live.aiSpeaking ? (
                            <Volume2 className="h-5 w-5" />
                          ) : (
                            <Headphones className="h-5 w-5" />
                          )
                        ) : (
                          <Phone className="h-5 w-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-duo-text">
                            {live.status === 'idle' &&
                              'Siap Call dengan Partner AI'}
                            {live.status === 'connecting' &&
                              'Menyambungkan panggilan & mic...'}
                            {live.status === 'connected' &&
                              (live.aiSpeaking
                                ? 'Partner AI sedang bicara...'
                                : live.vadMode === 'ptt'
                                  ? live.pttTalking
                                    ? 'Mendengarkan suaramu...'
                                    : 'Tahan tombol untuk bicara'
                                  : live.micActive
                                    ? 'Mic aktif — langsung ngomong'
                                    : 'Mic sedang dimute')}
                          </span>
                          {live.status === 'connected' && (
                            <span className="border border-duo-green/40 bg-duo-green/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-duo-green tabular-nums">
                              {formatStudyDuration(live.durationSeconds, true)}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-duo-muted">
                          {live.status === 'idle'
                            ? `Teleponan langsung ngikutin ${userCues.length} giliran dialogmu. Nggak harus hafal plek-ketiplek.`
                            : 'Ngomong natural saja dalam Bahasa Inggris — AI otomatis nyambung ke alur dialog.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Mic Level Bar when connected */}
                  {live.status === 'connected' && (
                    <div className="mt-3 flex items-center gap-2.5">
                      <span className="font-mono text-[10px] font-semibold text-duo-muted uppercase">
                        Mic
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden bg-duo-line">
                        <div
                          className={`h-full transition-all duration-75 ${micMeterColor}`}
                          style={{ width: `${Math.max(3, live.micLevel)}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-mono text-[10px] tabular-nums text-duo-muted">
                        {live.micLevel}%
                      </span>
                    </div>
                  )}

                  {/* Call Action Buttons */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {live.status === 'idle' ? (
                      <button
                        type="button"
                        onClick={handleStartDialogCall}
                        className="duo-btn duo-btn-primary w-full text-xs"
                      >
                        <Phone className="h-4 w-4" />
                        Mulai Call Percakapan
                      </button>
                    ) : (
                      <>
                        {live.status === 'connected' &&
                          (live.vadMode === 'auto' ? (
                            <button
                              type="button"
                              onClick={live.toggleMic}
                              className={`duo-btn flex-1 text-xs ${
                                live.micActive
                                  ? 'duo-btn-blue'
                                  : 'duo-btn-yellow'
                              }`}
                            >
                              {live.micActive ? (
                                <>
                                  <Mic className="h-4 w-4" /> Mic Aktif
                                </>
                              ) : (
                                <>
                                  <MicOff className="h-4 w-4" /> Mic Mute
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onPointerDown={live.startPtt}
                              onPointerUp={live.stopPtt}
                              onPointerCancel={live.stopPtt}
                              onPointerLeave={live.stopPtt}
                              className={`duo-btn flex-1 touch-none select-none text-xs ${
                                live.pttTalking
                                  ? 'duo-btn-primary'
                                  : 'duo-btn-brand'
                              }`}
                            >
                              <Mic className="h-4 w-4" />
                              {live.pttTalking
                                ? 'Lepas untuk Kirim'
                                : 'Tahan untuk Bicara'}
                            </button>
                          ))}

                        <button
                          type="button"
                          onClick={live.disconnectCall}
                          className={`duo-btn duo-btn-red text-xs ${
                            live.status === 'connecting' ? 'w-full' : ''
                          }`}
                        >
                          <PhoneOff className="h-4 w-4" />
                          {live.status === 'connecting'
                            ? 'Batal Menyambungkan'
                            : 'Akhiri Call'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Compact Teleprompter / Cue Card */}
                {currentCue && (
                  <div className="border border-duo-green/30 bg-[#10201d] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold tracking-wider text-duo-green uppercase">
                        Panduan Giliranmu · {safeCueIdx + 1} / {userCues.length}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReadMode((v) => !v);
                            setPeekedCueIdx(null);
                          }}
                          className={`rounded-[2px] border px-2 py-0.5 text-[11px] font-semibold transition active:scale-[0.98] ${
                            readMode
                              ? 'border-duo-blue/45 bg-duo-blue/15 text-duo-blue'
                              : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
                          }`}
                        >
                          {readMode ? 'Mode Baca' : 'Mode Ingat'}
                        </button>

                        {userCues.length > 1 && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={safeCueIdx === 0}
                              onClick={() => {
                                setCueIdx((i) => Math.max(0, i - 1));
                                setPeekedCueIdx(null);
                              }}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-duo-line bg-duo-bg text-duo-muted transition hover:text-duo-text disabled:opacity-35"
                              aria-label="Giliran sebelumnya"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={safeCueIdx >= userCues.length - 1}
                              onClick={() => {
                                setCueIdx((i) =>
                                  Math.min(userCues.length - 1, i + 1)
                                );
                                setPeekedCueIdx(null);
                              }}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-duo-line bg-duo-bg text-duo-muted transition hover:text-duo-text disabled:opacity-35"
                              aria-label="Giliran berikutnya"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="mt-2 text-sm font-semibold text-duo-text">
                      “{currentCue.indonesian || currentCue.english}”
                    </p>

                    {showEnglishCue ? (
                      <div className="mt-2 border-t border-duo-green/25 pt-2">
                        <div className="text-[10px] font-semibold tracking-wider text-duo-green uppercase">
                          Kalimat Pilihanmu
                        </div>
                        <p className="mt-0.5 text-sm font-medium text-duo-text">
                          {currentCue.english}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-2 flex items-center justify-between border-t border-duo-line/60 pt-2">
                        <span className="text-[11px] text-duo-muted">
                          Coba ucapkan langsung dengan kalimatmu sendiri
                        </span>
                        <button
                          type="button"
                          onClick={() => setPeekedCueIdx(safeCueIdx)}
                          className="rounded-[2px] border border-duo-line bg-duo-bg px-2 py-0.5 text-[11px] font-semibold text-duo-blue transition hover:border-duo-blue/60 active:scale-[0.98]"
                        >
                          Intip Inggris
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Live Call Transcript */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-wider text-duo-muted uppercase">
                      Live Subtitle Call
                    </span>
                    {live.status === 'idle' && live.subtitles.length > 0 && (
                      <button
                        type="button"
                        onClick={live.clearSubtitles}
                        className="inline-flex items-center gap-1 rounded-[2px] border border-duo-line px-2 py-0.5 text-[10px] font-semibold text-duo-muted hover:border-duo-red hover:text-duo-red"
                      >
                        <Trash2 className="h-3 w-3" /> Bersihkan
                      </button>
                    )}
                  </div>

                  <div className="h-[155px] space-y-2 overflow-y-auto border border-duo-line bg-duo-bg p-3 text-xs">
                    {live.subtitles.length === 0 ? (
                      <div className="py-10 text-center text-duo-muted">
                        Klik <b>Mulai Call Percakapan</b> di atas — transkrip
                        suaramu &amp; balasan Partner AI muncul otomatis di sini.
                      </div>
                    ) : (
                      live.subtitles.map((s) => (
                        <div
                          key={s.id}
                          className={`flex ${
                            s.role === 'user' ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          <div
                            className={`max-w-[85%] border px-2.5 py-1.5 leading-relaxed ${
                              s.role === 'user'
                                ? 'border-duo-blue/40 bg-[#162329] text-duo-text'
                                : 'border-duo-line bg-duo-card text-duo-text'
                            }`}
                          >
                            <span className="mr-1.5 text-[10px] font-semibold tracking-wider text-duo-blue uppercase">
                              {s.role === 'user' ? 'Kamu:' : 'Partner:'}
                            </span>
                            {s.text}
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={subtitleEndRef} />
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          /* TAB 2: NASKAH & DENGAR (2-Speaker Gemini TTS Podcast Bar + Full Script) */
          <>
            <div className="space-y-2 border-b border-duo-line bg-duo-card px-4 py-3 sm:px-5">
              <SmartAudioPlayerBar
                turns={multiSpeakerTurns}
                speakers={multiSpeakerConfig}
                targetLang={targetLang}
                playLabel="Putar Dialog (2 Suara)"
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-duo-muted">
                <span>
                  Suara manusia 2 pembicara (Kamu &amp; Partner) · bisa dijeda &amp; digeser
                </span>
                <button
                  type="button"
                  disabled={lines.length === 0}
                  onClick={() => void handleCopyScript()}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[2px] border border-duo-line bg-duo-card-sub px-2 text-[11px] font-medium text-duo-muted transition hover:border-duo-line-2 hover:text-duo-text active:scale-[0.98]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-duo-green" />
                      <span className="text-duo-green">Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {lines.length === 0 ? (
                <div className="py-10 text-center text-xs text-duo-muted">
                  Belum ada baris dialog di percakapan ini.
                </div>
              ) : (
                lines.map((line) => {
                  const isUser = line.speaker === 'user';
                  const key = line.english.trim().toLowerCase();
                  const isSaved = savedSet.has(key);
                  const isSaving = savingKey === key;

                  return (
                    <div
                      key={line.id}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`w-full max-w-[90%] border px-3.5 py-3 ${
                          isUser
                            ? 'border-duo-green/30 bg-[#10201d]'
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
                            <SmartAudioButton
                              text={line.english}
                              targetLang={targetLang}
                              voice={isUser ? userVoice : partnerVoice}
                              size="xs"
                              title="Dengar / jeda baris ini"
                            />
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
                              className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-1.5 text-[10px] font-semibold transition active:scale-[0.98] ${
                                isSaved
                                  ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                                  : 'border-duo-line bg-duo-bg/80 text-duo-muted hover:border-duo-blue/60 hover:text-duo-text'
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
