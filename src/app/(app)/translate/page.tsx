'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Languages,
  MessagesSquare,
  PanelLeft,
  PanelLeftClose,
  Phone,
  ScrollText,
  Send,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { SmartAudioButton } from '@/components/ui/SmartAudioButton';
import { DialogScriptModal } from '@/components/translate/DialogScriptModal';
import {
  getAlternateTtsVoice,
  getPreferredTtsVoice,
  playSoundFx,
  prefetchSmartAudio,
  stopAllSmartAudio,
} from '@/lib/audio-fx';
import {
  todayDateString,
  toLocalDateString,
  type TranslateAssistantReply,
  type TranslateChatMessage,
  type TranslateThreadMode,
  type TranslateThreadSummary,
  type VocabCard,
} from '@/types/database';

const TRANSLATE_STARTERS = [
  'bentar ya, aku lagi di jalan',
  'kemarin aku hampir ketiduran pas rapat',
  'jangan terlalu dipikirin lah',
  'aku lagi mager banget hari ini',
];

const DIALOG_STARTERS = [
  'gua nggak terlalu pede ngomong bahasa inggris di depan orang',
  'hari ini capek banget, kerjaan numpuk dari pagi',
  'lagi bingung weekend ini enaknya ngapain ya',
  'I want to practice casual English conversation today',
];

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

function formatThoughtUnit(ymd: string): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length === 3 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1) {
    return `Pikiran Sendiri · ${parts[2]} ${ID_SHORT_MONTHS[parts[1] - 1]}`;
  }
  return 'Pikiran Sendiri';
}

function formatThreadDate(iso: string): string {
  const ymd = toLocalDateString(iso);
  const parts = ymd.split('-').map(Number);
  if (parts.length === 3 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1) {
    return `${parts[2]} ${ID_SHORT_MONTHS[parts[1] - 1]}`;
  }
  return '';
}

export default function TranslatePage() {
  const { profile, ttsVoicePref } = useAppContext();
  const { toast } = useToast();
  const partnerVoice = getPreferredTtsVoice(ttsVoicePref);
  const userVoice = getAlternateTtsVoice(ttsVoicePref);

  const [threads, setThreads] = useState<TranslateThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<TranslateThreadMode>('dialog');
  const [messages, setMessages] = useState<TranslateChatMessage[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [desktopRailOpen, setDesktopRailOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showPartnerIndo, setShowPartnerIndo] = useState(true);
  const [scriptModalOpen, setScriptModalOpen] = useState(false);
  const [scriptInitialTab, setScriptInitialTab] = useState<'script' | 'practice'>(
    'practice'
  );

  const [savedSet, setSavedSet] = useState<Set<string>>(new Set());
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] =
    useState<TranslateThreadSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const tempSeqRef = useRef(0);
  const threadLoadSeqRef = useRef(0);

  useEffect(() => {
    let active = true;

    Promise.all([
      fetch('/api/translate', { cache: 'no-store' }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`, {
        cache: 'no-store',
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([chatData, vocabData]: [
          {
            threads?: TranslateThreadSummary[];
            activeThreadId?: string | null;
            activeMode?: TranslateThreadMode;
            messages?: TranslateChatMessage[];
          } | null,
          { words?: VocabCard[] } | null,
        ]) => {
          if (!active) return;
          if (chatData) {
            const loadedThreads = chatData.threads || [];
            setThreads(loadedThreads);
            setActiveThreadId(chatData.activeThreadId ?? null);
            if (chatData.activeThreadId) {
              setActiveMode(chatData.activeMode || 'translate');
            }
            setMessages(chatData.messages || []);
          }
          if (vocabData?.words) {
            setSavedSet(
              new Set(
                vocabData.words.map((w) =>
                  String(w.word || '').trim().toLowerCase()
                )
              )
            );
          }
        }
      )
      .catch(() => {
        if (active) toast('Gagal memuat riwayat percakapan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      stopAllSmartAudio();
    };
  }, [profile.target_lang, toast]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;
  const dialogAssistantMessages = messages.filter(
    (m) => m.role === 'assistant' && Boolean(m.reply)
  );
  const hasDialogTurns =
    activeMode === 'dialog' && dialogAssistantMessages.length > 0;
  const latestDialogClosed = Boolean(
    dialogAssistantMessages[dialogAssistantMessages.length - 1]?.reply?.isClosing
  );

  const openDialogModal = (initialTab: 'script' | 'practice') => {
    setScriptInitialTab(initialTab);
    setScriptModalOpen(true);
  };

  const handleNewChat = (preferredMode?: TranslateThreadMode) => {
    if (sending) return;
    threadLoadSeqRef.current += 1;
    setActiveThreadId(null);
    if (preferredMode) setActiveMode(preferredMode);
    setMessages([]);
    setLoadingThread(false);
    setMobileDrawerOpen(false);
    inputRef.current?.focus();
  };

  const handleSelectThread = async (thread: TranslateThreadSummary) => {
    if (sending) return;
    setMobileDrawerOpen(false);
    if (thread.id === activeThreadId && !loadingThread) return;

    const seq = ++threadLoadSeqRef.current;
    setActiveThreadId(thread.id);
    setActiveMode(thread.mode);
    setLoadingThread(true);

    try {
      const res = await fetch(
        `/api/translate?threadId=${encodeURIComponent(thread.id)}&mode=${encodeURIComponent(thread.mode)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        threads?: TranslateThreadSummary[];
        activeMode?: TranslateThreadMode;
        messages?: TranslateChatMessage[];
        error?: string;
      };
      if (seq !== threadLoadSeqRef.current) return;
      if (!res.ok) {
        toast(data.error || 'Gagal membuka percakapan.');
        return;
      }
      if (data.threads) setThreads(data.threads);
      if (data.activeMode) setActiveMode(data.activeMode);
      setMessages(data.messages || []);
    } catch {
      if (seq === threadLoadSeqRef.current) {
        toast('Gagal menghubungi server.');
      }
    } finally {
      if (seq === threadLoadSeqRef.current) {
        setLoadingThread(false);
      }
    }
  };

  const sendText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || sending) return;

    const targetThreadId = activeThreadId;
    const targetMode: TranslateThreadMode = activeThread
      ? activeThread.mode
      : activeMode;

    setInput('');
    setSending(true);

    tempSeqRef.current += 1;
    const tempId = `temp-u-${tempSeqRef.current}`;
    const optimisticUser: TranslateChatMessage = {
      id: tempId,
      role: 'user',
      text: clean,
      created_at: '',
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean,
          threadId: targetThreadId,
          mode: targetMode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        threadId?: string;
        mode?: TranslateThreadMode;
        threadTitle?: string;
        updatedAt?: string;
        userMessage?: TranslateChatMessage;
        assistantMessage?: TranslateChatMessage;
        error?: string;
      };

      if (!res.ok || !data.assistantMessage) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInput(clean);
        toast(data.error || 'Gagal memproses pesan. Coba lagi sebentar.');
        return;
      }

      const resolvedId = data.threadId || targetThreadId;
      const resolvedMode = data.mode || targetMode;

      if (resolvedId) {
        setActiveThreadId(resolvedId);
        setActiveMode(resolvedMode);
        const nowIso = data.updatedAt || data.assistantMessage.created_at || '';
        setThreads((prev) => {
          const existing = prev.find((t) => t.id === resolvedId);
          const updated: TranslateThreadSummary = existing
            ? {
                ...existing,
                updatedAt: nowIso || existing.updatedAt,
                promptCount: existing.promptCount + 1,
              }
            : {
                id: resolvedId,
                mode: resolvedMode,
                title: data.threadTitle || clean.slice(0, 46),
                updatedAt: nowIso,
                promptCount: 1,
              };
          return [updated, ...prev.filter((t) => t.id !== resolvedId)];
        });
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage || optimisticUser,
        data.assistantMessage!,
      ]);

      // Silently prefetch Gemini TTS while user reads the new reply -> 0ms playback on click!
      const newReply = data.assistantMessage.reply;
      if (newReply) {
        if (resolvedMode === 'dialog') {
          if (newReply.partnerReply?.english) {
            prefetchSmartAudio({
              text: newReply.partnerReply.english,
              targetLang: profile.target_lang,
              voice: getPreferredTtsVoice(),
            });
          }
          if (newReply.naturalEnglish) {
            prefetchSmartAudio({
              text: newReply.naturalEnglish,
              targetLang: profile.target_lang,
              voice: getAlternateTtsVoice(),
            });
          }
        } else if (newReply.naturalEnglish) {
          prefetchSmartAudio({
            text: newReply.naturalEnglish,
            targetLang: profile.target_lang,
            voice: getPreferredTtsVoice(),
          });
        }
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInput(clean);
      toast('Gagal menghubungi server.');
    } finally {
      setSending(false);
    }
  };

  const handleChooseDialogOption = async (
    messageId: string,
    selectedEnglish: string
  ) => {
    const cleanChoice = selectedEnglish.trim();
    if (!cleanChoice) return;

    // Optimistic update immediately
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.reply
          ? {
              ...m,
              reply: {
                ...m.reply,
                selectedEnglish: cleanChoice,
              },
            }
          : m
      )
    );

    try {
      const res = await fetch('/api/translate', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId, selectedEnglish: cleanChoice }),
      });
      if (!res.ok) {
        toast('Gagal menyimpan pilihan kalimat.');
      }
    } catch {
      toast('Gagal menghubungi server.');
    }
  };

  const handleSaveCard = async (payload: {
    word: string;
    meaning: string;
    ipa?: string;
    example?: string;
    exampleTranslation?: string;
    notes?: string;
    grammarTag?: string;
  }) => {
    const cleanWord = payload.word.trim();
    const key = cleanWord.toLowerCase();
    if (!cleanWord || savedSet.has(key) || savingKey) return;

    setSavingKey(key);
    try {
      const today = todayDateString();
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          useAI: false,
          targetLang: profile.target_lang,
          unit: formatThoughtUnit(today),
          source_module: 'indo_thought',
          grammar_tag: payload.grammarTag || 'Daily Expression',
          date: today,
          items: [
            {
              word: cleanWord,
              meaning: payload.meaning.trim(),
              ipa_phonetics: payload.ipa || '',
              example: payload.example || cleanWord,
              exampleTranslation:
                payload.exampleTranslation || payload.meaning.trim(),
              notes: payload.notes || '',
              source_module: 'indo_thought',
              grammar_tag: payload.grammarTag || 'Daily Expression',
            },
          ],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        added?: number;
        error?: string;
      };
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan ke daftar latihan.');
        return;
      }

      setSavedSet((prev) => new Set(prev).add(key));
      playSoundFx('correct');
      if ((data.added || 0) > 0) {
        toast('Tersimpan! Siap keluar di sesi Ulang dengan kalimat variasi baru.');
      } else {
        toast('Kalimat ini sudah ada di daftarmu.');
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveMainSentence = (reply: TranslateAssistantReply) => {
    const firstVar = reply.variations[0];
    const variationSummary = reply.variations
      .slice(0, 2)
      .map((v) => v.english)
      .join(' / ');
    const noteParts = [
      reply.shortNote,
      variationSummary ? `Variasi: ${variationSummary}` : '',
    ].filter(Boolean);

    void handleSaveCard({
      word: reply.naturalEnglish,
      meaning: reply.indonesianMeaning,
      ipa: reply.ipa,
      example: firstVar?.english || reply.naturalEnglish,
      exampleTranslation: firstVar?.indonesian || reply.indonesianMeaning,
      notes: noteParts.join(' · '),
      grammarTag: reply.grammarTag,
    });
  };

  const handleConfirmDeleteThread = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);

    try {
      const res = await fetch(
        `/api/translate?threadId=${encodeURIComponent(target.id)}&mode=${encodeURIComponent(target.mode)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        toast('Gagal menghapus percakapan.');
        return;
      }

      const remaining = threads.filter((t) => t.id !== target.id);
      setThreads(remaining);
      toast('Percakapan dihapus.');

      if (activeThreadId === target.id) {
        if (remaining.length > 0) {
          void handleSelectThread(remaining[0]);
        } else {
          setActiveThreadId(null);
          setMessages([]);
        }
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendText(input);
  };

  const renderHistoryList = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 pb-3">
        <span className="text-xs font-semibold tracking-wider text-duo-muted uppercase">
          Riwayat Percakapan
        </span>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-duo-line text-duo-muted hover:text-duo-text active:scale-[0.96]"
            aria-label="Tutup riwayat"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setDesktopRailOpen(false)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-transparent text-duo-muted transition hover:border-duo-line hover:text-duo-text active:scale-[0.96]"
            title="Sembunyikan riwayat"
            aria-label="Sembunyikan riwayat"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <button
        type="button"
        disabled={sending}
        onClick={() => handleNewChat()}
        className={`mb-3 inline-flex w-full items-center justify-center gap-2 rounded-[2px] border px-3 py-2.5 text-xs font-semibold transition active:scale-[0.98] ${
          activeThreadId === null
            ? 'border-duo-blue/50 bg-duo-blue/12 text-duo-blue'
            : 'border-duo-line bg-duo-card-sub text-duo-text hover:border-duo-blue/50'
        }`}
      >
        <SquarePen className="h-3.5 w-3.5" />
        <span>Percakapan Baru</span>
      </button>

      <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
        {loading ? (
          <div className="space-y-1.5">
            <div className="h-11 animate-pulse bg-duo-card-sub" />
            <div className="h-11 animate-pulse bg-duo-card-sub" />
            <div className="h-11 animate-pulse bg-duo-card-sub" />
          </div>
        ) : threads.length === 0 ? (
          <div className="border border-dashed border-duo-line px-3 py-5 text-center text-xs text-duo-muted">
            Belum ada riwayat. Mulai ketik kalimat di kanan!
          </div>
        ) : (
          threads.map((thread) => {
            const isActive = thread.id === activeThreadId;
            const dateLabel = formatThreadDate(thread.updatedAt);
            const isDialog = thread.mode === 'dialog';
            return (
              <div
                key={thread.id}
                className={`group flex items-center gap-1 border px-2.5 py-2 transition ${
                  isActive
                    ? 'border-duo-blue/40 bg-duo-blue/10 text-duo-text'
                    : 'border-transparent text-duo-muted hover:bg-duo-card-sub hover:text-duo-text'
                }`}
              >
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSelectThread(thread)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    {isDialog ? (
                      <MessagesSquare
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-duo-blue' : 'text-duo-muted'
                        }`}
                      />
                    ) : (
                      <Languages
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-duo-blue' : 'text-duo-muted'
                        }`}
                      />
                    )}
                    <span className="truncate text-xs font-semibold text-duo-text">
                      {thread.title}
                    </span>
                  </div>
                  <div className="mt-0.5 pl-5 text-[11px] text-duo-muted">
                    {isDialog ? 'Dialog · ' : ''}
                    {dateLabel ? `${dateLabel} · ` : ''}
                    {thread.promptCount}{' '}
                    {isDialog ? 'giliran' : 'kalimat'}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={sending}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(thread);
                  }}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] text-duo-muted opacity-70 transition hover:bg-duo-red/10 hover:text-duo-red sm:opacity-0 sm:group-hover:opacity-100"
                  title="Hapus percakapan ini"
                  aria-label={`Hapus percakapan ${thread.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const renderDialogAssistantMessage = (
    msg: TranslateChatMessage,
    reply: TranslateAssistantReply
  ) => {
    const chosenEnglish = (reply.selectedEnglish || reply.naturalEnglish).trim();
    const options = [
      {
        label: 'Utama (Natural)',
        english: reply.naturalEnglish,
        indonesian: reply.indonesianMeaning,
        ipa: reply.ipa,
      },
      ...reply.variations.map((v) => ({
        label: v.style,
        english: v.english,
        indonesian: v.indonesian || reply.indonesianMeaning,
        ipa: '',
      })),
    ];

    const partnerEn = reply.partnerReply?.english?.trim() || '';
    const partnerId = reply.partnerReply?.indonesian?.trim() || '';
    const partnerKey = partnerEn.toLowerCase();
    const isPartnerSaved = partnerKey ? savedSet.has(partnerKey) : false;
    const isPartnerSaving = savingKey === partnerKey;

    return (
      <div key={msg.id} className="space-y-2.5">
        {/* Part 1: User's English phrasing options (clickable radio selection + save) */}
        <div className="duo-card space-y-3 p-4 sm:p-4.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wider text-duo-green uppercase">
              {reply.inputMode === 'en_polish'
                ? 'Perbaikan & Pilihan Kalimatmu'
                : 'Kalimat Inggrismu · Pilih yang Pas'}
            </span>
            {reply.grammarTag && (
              <span className="border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[10px] font-medium text-duo-muted">
                {reply.grammarTag}
              </span>
            )}
          </div>

          {reply.correctionTip && (
            <div className="border border-duo-yellow/30 bg-duo-yellow/8 px-3 py-2 text-xs leading-relaxed text-duo-text">
              <span className="font-semibold text-duo-yellow">Tips: </span>
              {reply.correctionTip}
            </div>
          )}

          <div className="space-y-1.5">
            {options.map((opt, idx) => {
              const isSelected =
                opt.english.trim().toLowerCase() === chosenEnglish.toLowerCase();
              const optKey = opt.english.trim().toLowerCase();
              const optSaved = savedSet.has(optKey);
              const optSaving = savingKey === optKey;

              return (
                <div
                  key={idx}
                  onClick={() => void handleChooseDialogOption(msg.id, opt.english)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleChooseDialogOption(msg.id, opt.english);
                    }
                  }}
                  className={`flex cursor-pointer items-start justify-between gap-2.5 rounded-[2px] border px-3 py-2.5 transition ${
                    isSelected
                      ? 'border-duo-green/50 bg-duo-green/10'
                      : 'border-duo-line bg-duo-card-sub hover:border-duo-line-2 hover:bg-[#17242a]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span className="mt-0.5 shrink-0">
                      {isSelected ? (
                        <CheckCircle2 className="h-4 w-4 text-duo-green" />
                      ) : (
                        <Circle className="h-4 w-4 text-duo-muted/60" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-semibold tracking-wide uppercase ${
                            isSelected ? 'text-duo-green' : 'text-duo-blue'
                          }`}
                        >
                          {opt.label}
                        </span>
                        {isSelected && (
                          <span className="border border-duo-green/35 bg-duo-green/12 px-1.5 py-0.2 text-[10px] font-semibold text-duo-green">
                            Dipakai di dialog
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm font-semibold leading-snug text-duo-text">
                        {opt.english}
                      </p>
                      {opt.indonesian && (
                        <p className="mt-0.5 text-[11px] text-duo-muted">
                          {opt.indonesian}
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <SmartAudioButton
                      text={opt.english}
                      targetLang={profile.target_lang}
                      voice={userVoice}
                      size="sm"
                      showSlowToggle
                      title="Dengar pelafalan (bisa dijeda)"
                    />
                    <button
                      type="button"
                      disabled={optSaved || optSaving}
                      onClick={() =>
                        void handleSaveCard({
                          word: opt.english,
                          meaning: opt.indonesian || reply.indonesianMeaning,
                          ipa: opt.ipa,
                          example: partnerEn || opt.english,
                          exampleTranslation: partnerId || opt.indonesian,
                          notes: reply.shortNote,
                          grammarTag: reply.grammarTag,
                        })
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-[2px] border px-2 text-[11px] font-semibold transition active:scale-[0.98] ${
                        optSaved
                          ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                          : 'border-duo-line bg-duo-bg text-duo-muted hover:border-duo-blue/50 hover:text-duo-text'
                      }`}
                      title="Simpan ke daftar Ulang"
                    >
                      {optSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {optSaved ? 'Disimpan' : 'Simpan'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {reply.shortNote && (
            <p className="text-xs leading-relaxed text-duo-muted">
              {reply.shortNote}
            </p>
          )}

          {reply.keyPhrases.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-duo-muted">Frasa kunci:</span>
              {reply.keyPhrases.map((kp, idx) => {
                const kKey = kp.phrase.trim().toLowerCase();
                const kSaved = savedSet.has(kKey);
                const kSaving = savingKey === kKey;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={kSaved || kSaving}
                    onClick={() =>
                      void handleSaveCard({
                        word: kp.phrase,
                        meaning: kp.meaning,
                        ipa: kp.ipa,
                        example: chosenEnglish,
                        exampleTranslation: reply.indonesianMeaning,
                        notes: reply.shortNote,
                        grammarTag: reply.grammarTag,
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition active:scale-[0.98] ${
                      kSaved
                        ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                        : 'border-duo-line bg-duo-bg text-duo-text hover:border-duo-blue/50'
                    }`}
                  >
                    {kSaved ? (
                      <BookmarkCheck className="h-3 w-3" />
                    ) : (
                      <BookmarkPlus className="h-3 w-3 text-duo-blue" />
                    )}
                    <span>{kp.phrase}</span>
                    <span className="text-duo-muted">· {kp.meaning}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Part 2: Partner AI conversational reply */}
        {partnerEn && (
          <div className="border border-duo-blue/35 bg-[#111e24] px-4 py-3.5">
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-duo-blue uppercase">
                  <MessagesSquare className="h-3.5 w-3.5" />
                  <span>Partner AI Membalas</span>
                </div>
                <p className="mt-1.5 text-[15px] font-medium leading-relaxed text-duo-text">
                  {partnerEn}
                </p>
                {showPartnerIndo && partnerId && (
                  <p className="mt-1 text-xs leading-relaxed text-duo-muted">
                    {partnerId}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <SmartAudioButton
                  text={partnerEn}
                  targetLang={profile.target_lang}
                  voice={partnerVoice}
                  size="sm"
                  showSlowToggle
                  className="h-8 w-8"
                  title="Dengar balasan Partner AI (bisa dijeda)"
                />
                <button
                  type="button"
                  disabled={isPartnerSaved || isPartnerSaving}
                  onClick={() =>
                    void handleSaveCard({
                      word: partnerEn,
                      meaning: partnerId || partnerEn,
                      example: partnerEn,
                      exampleTranslation: partnerId,
                      notes: `Balasan Partner AI (${activeThread?.title || 'Dialog'})`,
                      grammarTag: reply.grammarTag || 'Daily Conversation',
                    })
                  }
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-[2px] border transition active:scale-[0.96] ${
                    isPartnerSaved
                      ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                      : 'border-duo-line bg-duo-bg/80 text-duo-muted hover:border-duo-blue/50 hover:text-duo-text'
                  }`}
                  title={
                    isPartnerSaved
                      ? 'Sudah tersimpan di Ulang'
                      : 'Simpan kalimat Partner AI ke Ulang'
                  }
                  aria-label="Simpan kalimat Partner AI"
                >
                  {isPartnerSaved ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <BookmarkPlus className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderTranslateAssistantMessage = (
    msg: TranslateChatMessage,
    reply: TranslateAssistantReply
  ) => {
    const mainKey = reply.naturalEnglish.trim().toLowerCase();
    const isMainSaved = savedSet.has(mainKey);
    const isMainSaving = savingKey === mainKey;

    return (
      <div key={msg.id} className="duo-card space-y-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wider text-duo-green uppercase">
            {reply.inputMode === 'en_polish'
              ? 'Versi Lebih Natural'
              : 'Cara Bilang Natural'}
          </span>
          {reply.grammarTag && (
            <span className="border border-duo-line bg-duo-card-sub px-2 py-0.5 text-[10px] font-medium text-duo-muted">
              {reply.grammarTag}
            </span>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold leading-snug text-duo-text sm:text-[17px]">
                {reply.naturalEnglish}
              </p>
              <p className="mt-1 text-xs text-duo-muted">
                {reply.indonesianMeaning}
              </p>
            </div>
            <SmartAudioButton
              text={reply.naturalEnglish}
              targetLang={profile.target_lang}
              size="md"
              showSlowToggle
              title="Dengar kalimat utama (bisa dijeda)"
            />
          </div>

          <button
            type="button"
            disabled={isMainSaved || isMainSaving}
            onClick={() => handleSaveMainSentence(reply)}
            className={`duo-btn w-full text-xs ${
              isMainSaved ? 'duo-btn-ghost text-duo-green' : 'duo-btn-primary'
            }`}
          >
            {isMainSaved ? (
              <>
                <BookmarkCheck className="h-4 w-4 text-duo-green" />
                Tersimpan di Daftar Ulang
              </>
            ) : isMainSaving ? (
              'Menyimpan...'
            ) : (
              <>
                <BookmarkPlus className="h-4 w-4" />
                Simpan Kalimat Utama
              </>
            )}
          </button>
        </div>

        {reply.variations.length > 0 && (
          <div className="space-y-1.5 border-t border-duo-line pt-3">
            <div className="text-[11px] font-semibold tracking-wider text-duo-muted uppercase">
              Variasi Beda Dikit-Dikit
            </div>
            {reply.variations.map((v, idx) => {
              const vKey = v.english.trim().toLowerCase();
              const vSaved = savedSet.has(vKey);
              const vSaving = savingKey === vKey;
              return (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 border border-duo-line bg-duo-card-sub px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1 text-xs">
                    <span className="font-semibold text-duo-blue">
                      {v.style}
                    </span>
                    <p className="mt-0.5 font-medium text-duo-text">
                      {v.english}
                    </p>
                    {v.indonesian && (
                      <p className="mt-0.5 text-[11px] text-duo-muted">
                        {v.indonesian}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <SmartAudioButton
                      text={v.english}
                      targetLang={profile.target_lang}
                      size="sm"
                      showSlowToggle
                      title="Dengar variasi (bisa dijeda)"
                    />
                    <button
                      type="button"
                      disabled={vSaved || vSaving}
                      onClick={() =>
                        void handleSaveCard({
                          word: v.english,
                          meaning: v.indonesian || reply.indonesianMeaning,
                          example: reply.naturalEnglish,
                          exampleTranslation: reply.indonesianMeaning,
                          notes: `${v.style} · ${reply.shortNote}`.trim(),
                          grammarTag: reply.grammarTag,
                        })
                      }
                      className={`inline-flex h-7 items-center gap-1 rounded-[2px] border px-2 text-[11px] font-semibold transition active:scale-[0.98] ${
                        vSaved
                          ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                          : 'border-duo-line bg-duo-bg text-duo-muted hover:border-duo-blue/50 hover:text-duo-text'
                      }`}
                      title="Simpan variasi ini juga"
                    >
                      {vSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      )}
                      <span>{vSaved ? 'Disimpan' : 'Simpan'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {reply.shortNote && (
          <p className="text-xs leading-relaxed text-duo-muted">
            {reply.shortNote}
          </p>
        )}

        {reply.keyPhrases.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] text-duo-muted">Frasa kunci:</span>
            {reply.keyPhrases.map((kp, idx) => {
              const kKey = kp.phrase.trim().toLowerCase();
              const kSaved = savedSet.has(kKey);
              const kSaving = savingKey === kKey;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={kSaved || kSaving}
                  onClick={() =>
                    void handleSaveCard({
                      word: kp.phrase,
                      meaning: kp.meaning,
                      ipa: kp.ipa,
                      example: reply.naturalEnglish,
                      exampleTranslation: reply.indonesianMeaning,
                      notes: reply.shortNote,
                      grammarTag: reply.grammarTag,
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition active:scale-[0.98] ${
                    kSaved
                      ? 'border-duo-green/35 bg-duo-green/10 text-duo-green'
                      : 'border-duo-line bg-duo-bg text-duo-text hover:border-duo-blue/50'
                  }`}
                  title="Klik untuk simpan frasa ini saja"
                >
                  {kSaved ? (
                    <BookmarkCheck className="h-3 w-3" />
                  ) : (
                    <BookmarkPlus className="h-3 w-3 text-duo-blue" />
                  )}
                  <span>{kp.phrase}</span>
                  <span className="text-duo-muted">· {kp.meaning}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-[calc(100dvh-150px)] gap-4 animate-fade-in lg:min-h-[calc(100dvh-110px)]">
      {/* Desktop Gemini-Style Left History Rail */}
      {desktopRailOpen && (
        <aside
          aria-label="Riwayat Percakapan Terjemah"
          className="duo-card sticky top-[84px] hidden h-[calc(100dvh-116px)] w-[248px] shrink-0 flex-col p-3.5 lg:flex"
        >
          {renderHistoryList(false)}
        </aside>
      )}

      {/* Mobile Slide-Over History Drawer */}
      {mobileDrawerOpen && (
        <>
          <div
            className="fixed inset-0 z-[85] bg-black/75 lg:hidden"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside
            aria-label="Riwayat Percakapan"
            className="fixed top-0 bottom-0 left-0 z-[90] flex w-[285px] max-w-[85vw] flex-col border-r border-duo-line bg-duo-sidebar p-4 lg:hidden"
          >
            {renderHistoryList(true)}
          </aside>
        </>
      )}

      {/* Main Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {/* Compact Chat Header */}
        <div className="duo-card-hero flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {/* Mobile Riwayat Toggle */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[2px] border border-duo-line bg-duo-card-sub px-2.5 text-xs font-semibold text-duo-text transition hover:border-duo-blue/50 active:scale-[0.98] lg:hidden"
              title="Buka riwayat percakapan"
            >
              <PanelLeft className="h-3.5 w-3.5 text-duo-muted" />
              <span>Riwayat</span>
              {threads.length > 0 && (
                <span className="bg-duo-bg px-1.5 py-0.2 font-mono text-[10px] tabular-nums text-duo-muted">
                  {threads.length}
                </span>
              )}
            </button>

            {/* Desktop Re-open History Rail Toggle */}
            {!desktopRailOpen && (
              <button
                type="button"
                onClick={() => setDesktopRailOpen(true)}
                className="hidden h-8 shrink-0 items-center gap-1.5 rounded-[2px] border border-duo-line bg-duo-card-sub px-2.5 text-xs font-semibold text-duo-text transition hover:border-duo-blue/50 active:scale-[0.98] lg:inline-flex"
                title="Tampilkan riwayat percakapan"
              >
                <PanelLeft className="h-3.5 w-3.5 text-duo-muted" />
                <span>Riwayat</span>
                {threads.length > 0 && (
                  <span className="bg-duo-bg px-1.5 py-0.2 font-mono text-[10px] tabular-nums text-duo-muted">
                    {threads.length}
                  </span>
                )}
              </button>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-sm font-bold tracking-tight text-duo-text sm:text-base">
                  {activeThread ? activeThread.title : 'Percakapan Baru'}
                </h1>
                {activeThread && (
                  <span
                    className={`shrink-0 border px-1.5 py-0.5 text-[10px] font-semibold ${
                      activeMode === 'dialog'
                        ? 'border-duo-blue/35 bg-duo-blue/10 text-duo-blue'
                        : 'border-duo-line bg-duo-card-sub text-duo-muted'
                    }`}
                  >
                    {activeMode === 'dialog' ? 'Dialog AI' : 'Terjemah'}
                  </span>
                )}
              </div>
              <p className="hidden truncate text-[11px] text-duo-muted sm:block">
                {activeMode === 'dialog'
                  ? 'Ketik Indo atau Inggris → pilih kalimat pas → AI balas nyambung jadi dialog 2 orang.'
                  : 'Ketik Bahasa Indonesia → versi Inggris natural + variasi beda dikit-dikit → 1 klik simpan.'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasDialogTurns && (
              <>
                <button
                  type="button"
                  onClick={() => setShowPartnerIndo((v) => !v)}
                  className="inline-flex h-8 items-center gap-1 rounded-[2px] border border-duo-line bg-duo-card-sub px-2 text-xs font-medium text-duo-muted transition hover:border-duo-line-2 hover:text-duo-text active:scale-[0.98]"
                  title={
                    showPartnerIndo
                      ? 'Sembunyikan terjemahan balasan AI'
                      : 'Tampilkan terjemahan balasan AI'
                  }
                >
                  {showPartnerIndo ? (
                    <Eye className="h-3.5 w-3.5 text-duo-blue" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">Indo</span>
                </button>

                <button
                  type="button"
                  onClick={() => openDialogModal('practice')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-duo-blue/45 bg-duo-blue/12 px-2.5 text-xs font-semibold text-duo-blue transition hover:bg-duo-blue/20 active:scale-[0.98]"
                  title="Call langsung dengan Partner AI sesuai dialog ini"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>Call Percakapan</span>
                </button>
              </>
            )}

            <button
              type="button"
              disabled={sending}
              onClick={() => handleNewChat()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-duo-line bg-duo-card-sub px-2.5 text-xs font-semibold text-duo-text transition hover:border-duo-blue/50 hover:text-duo-blue active:scale-[0.98]"
              title="Mulai percakapan baru"
            >
              <SquarePen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Baru</span>
            </button>

            {activeThread && (
              <button
                type="button"
                disabled={sending}
                onClick={() => setDeleteTarget(activeThread)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-duo-line text-duo-muted transition hover:border-duo-red/50 hover:text-duo-red active:scale-[0.96]"
                title="Hapus percakapan ini"
                aria-label="Hapus percakapan ini"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Chat Stream */}
        <div className="flex-1 space-y-3 overflow-y-auto pb-2">
          {loading || loadingThread ? (
            <div className="space-y-3 py-4">
              <div className="ml-auto h-11 w-48 animate-pulse bg-duo-card" />
              <div className="h-36 w-full animate-pulse bg-duo-card" />
            </div>
          ) : messages.length === 0 ? (
            <div className="duo-card p-5 text-center sm:p-7">
              {/* Clean 2-Mode Toggle (Terjemah vs Dialog AI) */}
              <div className="mx-auto inline-flex border border-duo-line bg-duo-bg p-1">
                <button
                  type="button"
                  onClick={() => setActiveMode('dialog')}
                  className={`inline-flex items-center gap-1.5 rounded-[2px] px-3.5 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                    activeMode === 'dialog'
                      ? 'bg-duo-blue/15 text-duo-blue'
                      : 'text-duo-muted hover:text-duo-text'
                  }`}
                >
                  <MessagesSquare className="h-3.5 w-3.5" />
                  <span>Dialog AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('translate')}
                  className={`inline-flex items-center gap-1.5 rounded-[2px] px-3.5 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                    activeMode === 'translate'
                      ? 'bg-duo-blue/15 text-duo-blue'
                      : 'text-duo-muted hover:text-duo-text'
                  }`}
                >
                  <Languages className="h-3.5 w-3.5" />
                  <span>Terjemah</span>
                </button>
              </div>

              <h2 className="mt-4 text-base font-bold text-duo-text">
                {activeMode === 'dialog'
                  ? 'Ngobrol 2 Orang Tanpa Takut Mentok'
                  : 'Lagi kepikiran mau bilang apa?'}
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-duo-muted">
                {activeMode === 'dialog' ? (
                  <>
                    Ketik pakai <b className="text-duo-text">Bahasa Indonesia atau Inggris sebisanya</b>. AI ubah jadi natural, kamu pilih kalimat yang paling pas, lalu AI balas nyambung terus jadi{' '}
                    <b className="text-duo-text">Naskah Dialog 2 Orang</b>.
                  </>
                ) : (
                  <>
                    Tulis kata atau kalimat Bahasa Indonesia apa saja di bawah. Dapat versi Inggris natural + variasi beda dikit-dikit, lalu 1 klik simpan ke tab{' '}
                    <b className="text-duo-text">Ulang</b>.
                  </>
                )}
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {(activeMode === 'dialog'
                  ? DIALOG_STARTERS
                  : TRANSLATE_STARTERS
                ).map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendText(sample)}
                    className="rounded-[2px] border border-duo-line bg-duo-card-sub px-3 py-2 text-xs font-medium text-duo-text transition hover:border-duo-blue/50 hover:bg-duo-blue/10 active:scale-[0.98]"
                  >
                    “{sample}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] border border-duo-line-2 bg-[#162329] px-4 py-2.5 text-sm text-duo-text">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              const reply = msg.reply;
              if (!reply) return null;

              const isDialogMsg =
                reply.mode === 'dialog' || Boolean(reply.partnerReply?.english);

              return isDialogMsg
                ? renderDialogAssistantMessage(msg, reply)
                : renderTranslateAssistantMessage(msg, reply);
            })
          )}

          {hasDialogTurns && !sending && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2.5 border px-4 py-3 ${
                latestDialogClosed
                  ? 'border-duo-green/45 bg-duo-green/10'
                  : 'border-duo-line bg-duo-card-sub'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-duo-text">
                  {latestDialogClosed
                    ? 'Percakapan selesai! Yuk langsung coba latihan dialognya.'
                    : `Sudah ${dialogAssistantMessages.length} giliran — cukup segini dulu?`}
                </p>
                <p className="mt-0.5 text-[11px] text-duo-muted">
                  Bisa langsung berhenti kapan saja, atau lanjut balas kalau masih mau ngobrol.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openDialogModal('script')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-duo-line bg-duo-bg px-2.5 text-xs font-semibold text-duo-muted transition hover:border-duo-line-2 hover:text-duo-text active:scale-[0.98]"
                >
                  <ScrollText className="h-3.5 w-3.5" />
                  <span>Naskah</span>
                </button>
                <button
                  type="button"
                  onClick={() => openDialogModal('practice')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-[#75b7c5] px-3 text-xs font-semibold text-[#0c1316] transition hover:bg-[#8ac7d4] active:scale-[0.98]"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>Selesai &amp; Call Percakapan</span>
                </button>
              </div>
            </div>
          )}

          {sending && (
            <div className="duo-card flex items-center gap-2.5 p-4 text-xs text-duo-muted">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-duo-line border-t-duo-blue" />
              <span>
                {activeMode === 'dialog'
                  ? 'Menyusun kalimat naturalmu & menyiapkan balasan Partner AI...'
                  : 'Mencari ungkapan Inggris yang paling natural...'}
              </span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Bottom Chat Input */}
        <form
          onSubmit={handleFormSubmit}
          className="sticky bottom-16 z-20 flex items-end gap-2 border border-duo-line bg-duo-card p-2 lg:bottom-4"
        >
          <textarea
            ref={inputRef}
            rows={1}
            disabled={sending}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendText(input);
              }
            }}
            placeholder={
              activeMode === 'dialog'
                ? 'Balas pakai Bahasa Indonesia atau Inggris sebisanya...'
                : 'Ketik kata atau kalimat Bahasa Indonesia...'
            }
            className="max-h-28 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-duo-text placeholder:text-duo-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="duo-btn duo-btn-primary h-10 min-h-0 shrink-0 px-3.5"
            aria-label="Kirim"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>

      <DialogScriptModal
        open={scriptModalOpen}
        initialTab={scriptInitialTab}
        title={activeThread?.title || 'Naskah Dialog'}
        messages={messages}
        targetLang={profile.target_lang}
        savedSet={savedSet}
        savingKey={savingKey}
        onSaveLine={handleSaveCard}
        onClose={() => setScriptModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        icon="🗑️"
        title="Hapus Percakapan Ini?"
        description={
          deleteTarget
            ? `Percakapan "${deleteTarget.title}" akan dihapus dari riwayat. Semua kalimat yang sudah kamu simpan ke Kosakata tetap aman.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        variant="red"
        loading={deleting}
        onConfirm={() => void handleConfirmDeleteThread()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
