'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Send, Volume2 } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { speakBrowser } from '@/lib/audio-fx';
import type { CoachMessageContent } from '@/types/database';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  content_json: CoachMessageContent;
  created_at: string;
}

export default function CoachPage() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    fetch('/api/ai/coach', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { messages?: ChatItem[] } | null) => {
        if (active && data?.messages) {
          setMessages(data.messages);
        }
      })
      .catch(() => {
        if (active) toast('Gagal memuat riwayat chat Coach AI.');
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [profile.target_lang, toast]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    if (!overrideText) setInput('');
    msgSeqRef.current += 1;
    const optimisticUser: ChatItem = {
      id: `temp-${msgSeqRef.current}`,
      role: 'user',
      content_json: { text },
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setSending(true);

    try {
      const res = await fetch('/api/ai/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Coach AI sedang sibuk.');
        msgSeqRef.current += 1;
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${msgSeqRef.current}`,
            role: 'assistant',
            content_json: {
              targetText: 'Let us try again in a moment!',
              tip: data.error || 'Layanan AI sedang sibuk. Coba kirim lagi ya.',
            },
            created_at: new Date().toISOString(),
          },
        ]);
        return;
      }

      const botMsg = data.assistantMessage as ChatItem;
      setMessages((prev) => [...prev, botMsg]);
      if (botMsg.content_json?.targetText) {
        speakBrowser(botMsg.content_json.targetText, profile.target_lang);
      }
    } catch {
      toast('Gagal mengirim pesan.');
    } finally {
      setSending(false);
    }
  };

  const handleReset = async () => {
    setResetOpen(false);
    try {
      const res = await fetch('/api/ai/coach', { method: 'DELETE' });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.welcome ? [data.welcome] : []);
        toast('Obrolan direset bersih ✨');
      }
    } catch {
      toast('Gagal mereset obrolan.');
    }
  };

  const lastBotMsg = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant');
  const quickReplies = lastBotMsg?.content_json?.quickReplies || [];

  const title =
    profile.target_lang === 'Russian'
      ? '💬 Tutor Rusia AI'
      : profile.target_lang === 'English'
        ? `💬 Coach TOEFL ${profile.toefl_track} & English AI`
        : `💬 Personal Coach ${profile.target_lang} AI`;

  return (
    <div className="duo-card flex h-[calc(100dvh-105px)] min-h-[520px] flex-col p-4 sm:p-5 animate-fade-in">
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-duo-line pb-3">
        <div>
          <h1 className="text-lg font-black text-duo-text">{title}</h1>
          <p className="text-xs text-duo-muted">
            Riwayat tersimpan permanen di Supabase · Terhubung ke kosakatamu
          </p>
        </div>
        <button
          type="button"
          onClick={() => setResetOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-duo-line px-3 py-1.5 text-xs font-extrabold text-duo-muted transition hover:border-duo-red hover:text-duo-red"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {loadingHistory ? (
          <div className="py-12 text-center text-sm text-duo-muted">
            Memuat riwayat percakapan...
          </div>
        ) : (
          messages.map((m) => {
            if (m.role === 'user') {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-duo-blue px-4 py-2.5 text-sm font-bold text-white shadow">
                    {m.content_json.text}
                  </div>
                </div>
              );
            }

            const c = m.content_json;
            return (
              <div key={m.id} className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-bl-sm border-2 border-duo-line bg-duo-card-sub px-4 py-3 text-sm leading-relaxed">
                  {c.targetText && (
                    <div className="flex flex-wrap items-center gap-2 text-base font-extrabold text-duo-text">
                      <span>{c.targetText}</span>
                      <button
                        type="button"
                        onClick={() =>
                          speakBrowser(c.targetText!, profile.target_lang)
                        }
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-duo-blue text-white active:scale-95"
                        title="Dengar pengucapan"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {c.reading && (
                    <div className="mt-1 font-mono text-xs font-bold text-duo-yellow">
                      {c.reading}
                    </div>
                  )}
                  {c.translation && (
                    <div className="mt-0.5 text-xs italic text-duo-muted">
                      “{c.translation}”
                    </div>
                  )}
                  {c.tip && (
                    <div className="mt-2.5 border-t border-duo-line/70 pt-2.5 text-[15px] leading-relaxed text-duo-text/95">
                      {c.tip}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-duo-line bg-duo-card-sub px-4 py-2.5 text-xs font-bold text-duo-muted">
              Coach AI sedang mengetik...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Replies */}
      {quickReplies.length > 0 && !sending && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {quickReplies.map((qr, i) => (
            <button
              key={i}
              type="button"
              onClick={() => void sendMessage(qr)}
              className="shrink-0 rounded-full border border-duo-blue/40 bg-duo-blue/12 px-3 py-1.5 text-xs font-bold text-duo-blue transition hover:bg-duo-blue hover:text-white"
            >
              {qr}
            </button>
          ))}
        </div>
      )}

      {/* Input Row */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="mt-3 flex items-center gap-2 border-t border-duo-line pt-3"
      >
        <input
          type="text"
          value={input}
          disabled={sending}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            profile.target_lang === 'Russian'
              ? 'Ketik Rusia / Latin / Indo atau tanya cara baca...'
              : 'Tanya rumus TOEFL, sinonim, atau ajak latihan dialog...'
          }
          className="duo-input flex-1"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          className="duo-btn duo-btn-primary px-4"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Kirim</span>
        </button>
      </form>

      <ConfirmModal
        open={resetOpen}
        icon="🔄"
        title="Mulai Ulang Obrolan?"
        description={`Riwayat chat Coach AI untuk bahasa ${profile.target_lang} akan dihapus dan dimulai dari awal.`}
        confirmLabel="Ya, Reset"
        variant="red"
        onConfirm={handleReset}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
