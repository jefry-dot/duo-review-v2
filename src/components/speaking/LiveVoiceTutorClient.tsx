'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Headphones,
  MessageSquareShare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Target,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { getPreferredTtsVoice } from '@/lib/audio-fx';
import {
  useGeminiLiveSession,
  type LiveScenarioId,
} from '@/hooks/useGeminiLiveSession';
import {
  formatStudyDuration,
  todayDateString,
  type DuolingoLog,
  type VocabCard,
} from '@/types/database';

const SCENARIOS: Array<{
  id: LiveScenarioId;
  emoji: string;
  label: string;
  desc: string;
}> = [
  {
    id: 'daily',
    emoji: '☕',
    label: 'Daily Conversation',
    desc: 'Ngobrol santai sehari-hari agar lidah luwes',
  },
  {
    id: 'standup',
    emoji: '💻',
    label: 'Daily Standup & Meeting',
    desc: 'Lapor progres kerja, blockers & diskusi tim kantor',
  },
  {
    id: 'interview',
    emoji: '💼',
    label: 'Job / LPDP Interview',
    desc: 'Simulasi wawancara kerja atau beasiswa dengan STAR',
  },
  {
    id: 'toefl',
    emoji: '🎯',
    label: 'TOEFL Speaking Coach',
    desc: 'Latihan spontan 2 arah dengan koreksi langsung',
  },
  {
    id: 'vocab_review',
    emoji: '🧠',
    label: 'Review Words Practice',
    desc: 'Praktik ngomong pakai kata tersulit di databasemu',
  },
];

export interface LiveVoiceTutorClientProps {
  initialLogId?: string | null;
}

export function LiveVoiceTutorClient({
  initialLogId = null,
}: LiveVoiceTutorClientProps) {
  const { profile, advancedMode, ttsVoicePref } = useAppContext();
  const { toast } = useToast();

  const [scenario, setScenario] = useState<LiveScenarioId>(
    initialLogId ? 'vocab_review' : advancedMode ? 'daily' : 'vocab_review'
  );
  const [practiceWords, setPracticeWords] = useState<
    Array<{ word: string; meaning: string }>
  >([]);
  const [activeDuolingoLog, setActiveDuolingoLog] = useState<DuolingoLog | null>(
    null
  );
  const [useDuolingoMission, setUseDuolingoMission] = useState(true);
  const [textInput, setTextInput] = useState('');
  const [sendingToCoach, setSendingToCoach] = useState(false);
  const [sentToCoach, setSentToCoach] = useState(false);
  const subtitleEndRef = useRef<HTMLDivElement | null>(null);

  const live = useGeminiLiveSession({
    targetLang: profile.target_lang,
    onNotify: toast,
  });

  useEffect(() => {
    let active = true;
    fetch(`/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { words?: VocabCard[] } | null) => {
        if (!active || !d?.words) return;
        const sorted = [...d.words]
          .sort((a, b) => (b.lapses || 0) - (a.lapses || 0))
          .slice(0, 6)
          .map((w) => ({ word: w.word, meaning: w.meaning }));
        setPracticeWords(sorted);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [profile.target_lang]);

  useEffect(() => {
    let active = true;
    const url = initialLogId
      ? `/api/duolingo/logs?id=${encodeURIComponent(initialLogId)}`
      : '/api/duolingo/logs?limit=1';

    fetch(url, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { log?: DuolingoLog; logs?: DuolingoLog[] } | null) => {
        if (!active || !d) return;
        const found = d.log || d.logs?.[0] || null;
        setActiveDuolingoLog(found);
        if (initialLogId && found) {
          setUseDuolingoMission(true);
          setScenario((prev) =>
            prev === 'vocab_review' || prev === 'daily' ? prev : 'vocab_review'
          );
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [initialLogId, profile.target_lang]);

  useEffect(() => {
    subtitleEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [live.subtitles]);

  const visibleScenarios = advancedMode
    ? SCENARIOS
    : [
        {
          id: 'vocab_review' as const,
          emoji: '🧠',
          label: 'Pakai Kosakataku',
          desc: 'Ngobrol 1–2 menit sambil nyelipin kata yang lagi kamu hafalin',
        },
        {
          id: 'daily' as const,
          emoji: '☕',
          label: 'Ngobrol Harian Santai',
          desc: 'Obrolan ringan sehari-hari biar lidah makin luwes',
        },
      ];

  const effectiveScenario: LiveScenarioId =
    !advancedMode && scenario !== 'vocab_review' && scenario !== 'daily'
      ? 'vocab_review'
      : scenario;

  const activeScenario =
    visibleScenarios.find((s) => s.id === effectiveScenario) || visibleScenarios[0];

  const handleStartCall = () => {
    setSentToCoach(false);
    void live.startCall(effectiveScenario, getPreferredTtsVoice(ttsVoicePref), {
      logId: useDuolingoMission ? activeDuolingoLog?.id : undefined,
      useDuolingoContext: useDuolingoMission,
    });
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (live.sendTextMessage(textInput)) {
      setTextInput('');
    }
  };

  const handleSendSummaryToCoach = async () => {
    if (live.subtitles.length === 0 || sendingToCoach) return;
    setSendingToCoach(true);
    try {
      const res = await fetch('/api/ai/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'live-summary',
          scenarioTitle: activeScenario.label,
          durationSeconds: live.durationSeconds,
          date: todayDateString(),
          transcript: live.subtitles.map((s) => ({
            role: s.role,
            text: s.text,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal mengirim ringkasan ke Coach AI.');
        return;
      }
      setSentToCoach(true);
      toast('✅ Ringkasan & koreksi sesi tersimpan di Coach AI!');
    } catch {
      toast('Gagal menghubungi server Coach AI.');
    } finally {
      setSendingToCoach(false);
    }
  };

  const micMeterColor =
    live.micLevel > 75
      ? 'bg-duo-yellow'
      : live.micLevel > 15
        ? 'bg-duo-green'
        : 'bg-duo-blue';

  return (
    <div className="space-y-4">
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {advancedMode && (
              <span className="border border-duo-blue/45 bg-duo-blue/12 px-2.5 py-0.5 text-[11px] font-semibold text-duo-blue">
                Gemini 3.8 Live · Bidirectional Voice WebSocket
              </span>
            )}
            <h2 className={`${advancedMode ? 'mt-1.5' : ''} text-base font-bold text-duo-text`}>
              {advancedMode
                ? `Live Voice Tutor (${profile.target_lang})`
                : 'Ngobrol Suara Santai (1–2 Menit)'}
            </h2>
            <p className="text-xs text-duo-muted">
              {advancedMode ? (
                <>
                  Teleponan 2 arah real-time pakai Ephemeral Token. Pilih{' '}
                  <b>Push-to-Talk</b> di tempat bising agar lebih hemat token.
                </>
              ) : (
                <>
                  Ngobrol 2 arah kayak teleponan biasa. Kalau lagi di tempat rame, pilih{' '}
                  <b>Push-to-Talk</b>.
                </>
              )}
            </p>
          </div>

          <div className="flex border border-duo-line bg-duo-bg p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => live.setVadMode('auto')}
              className={`rounded-[2px] px-2.5 py-1.5 transition active:scale-[0.98] ${
                live.vadMode === 'auto'
                  ? 'bg-[#75b7c5] text-[#0c1316]'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              {advancedMode ? 'Auto VAD' : 'Otomatis'}
            </button>
            <button
              type="button"
              onClick={() => live.setVadMode('ptt')}
              className={`rounded-[2px] px-2.5 py-1.5 transition active:scale-[0.98] ${
                live.vadMode === 'ptt'
                  ? 'bg-[#75b7c5] text-[#0c1316]'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              Push-to-Talk
            </button>
          </div>
        </div>

        {/* Roleplay Scenarios */}
        <div
          className={`mt-4 grid grid-cols-1 gap-2 ${
            advancedMode ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          {visibleScenarios.map((sc) => (
            <button
              key={sc.id}
              type="button"
              disabled={live.status !== 'idle'}
              onClick={() => setScenario(sc.id)}
              className={`rounded-[2px] border p-3 text-left transition active:scale-[0.99] ${
                effectiveScenario === sc.id
                  ? 'border-duo-blue bg-duo-blue/12'
                  : 'border-duo-line bg-duo-card-sub hover:border-duo-line-2'
              } ${live.status !== 'idle' ? 'opacity-60' : ''}`}
            >
              <div className="text-sm font-semibold text-duo-text">
                {sc.label}
              </div>
              <div className="mt-0.5 text-xs text-duo-muted">{sc.desc}</div>
            </button>
          ))}
        </div>

        {/* Duolingo Mission Strip (auto-pulled from latest or selected Duolingo log) */}
        {activeDuolingoLog &&
          (effectiveScenario === 'vocab_review' || effectiveScenario === 'daily') && (
            useDuolingoMission ? (
              <div className="mt-4 border border-duo-blue/35 bg-duo-blue/[0.07] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-duo-blue">
                    <Target className="h-3.5 w-3.5 shrink-0" />
                    <span>Misi dari Duolingo: {activeDuolingoLog.summary_title}</span>
                  </div>
                  <button
                    type="button"
                    disabled={live.status !== 'idle'}
                    onClick={() => setUseDuolingoMission(false)}
                    className="text-[11px] font-medium text-duo-muted transition hover:text-duo-text disabled:opacity-40"
                  >
                    Lepas misi
                  </button>
                </div>

                {Array.isArray(activeDuolingoLog.saved_words_json) &&
                  activeDuolingoLog.saved_words_json.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[...activeDuolingoLog.saved_words_json]
                        .sort(
                          (a, b) => (b.fromMistake ? 1 : 0) - (a.fromMistake ? 1 : 0)
                        )
                        .slice(0, 5)
                        .map((w, idx) => (
                          <span
                            key={`${w.word}-${idx}`}
                            className="border border-duo-line bg-duo-bg px-2.5 py-1 text-xs"
                          >
                            <b className="text-duo-text">{w.word}</b>
                            {w.meaning && (
                              <span className="text-duo-muted"> · {w.meaning}</span>
                            )}
                          </span>
                        ))}
                    </div>
                  )}
              </div>
            ) : (
              <div className="mt-3 text-right">
                <button
                  type="button"
                  disabled={live.status !== 'idle'}
                  onClick={() => setUseDuolingoMission(true)}
                  className="text-[11px] font-semibold text-duo-blue hover:underline disabled:opacity-40"
                >
                  Aktifkan lagi misi Duolingo ({activeDuolingoLog.summary_title})
                </button>
              </div>
            )
          )}

        {/* Target Vocab Cheat-Sheet when practicing saved words (shown if no Duolingo mission active) */}
        {effectiveScenario === 'vocab_review' &&
          practiceWords.length > 0 &&
          !(activeDuolingoLog && useDuolingoMission) && (
          <div className="mt-4 border border-duo-blue/35 bg-duo-blue/[0.06] p-3.5">
            <div className="text-[11px] font-semibold tracking-wider text-duo-blue uppercase">
              Coba selipkan kata-kata ini pas ngobrol:
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {practiceWords.map((w) => (
                <span
                  key={w.word}
                  className="inline-flex items-center gap-1 border border-duo-line bg-duo-bg px-2.5 py-1 text-xs"
                >
                  <b className="text-duo-text">{w.word}</b>
                  <span className="text-duo-muted">· {w.meaning}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Live Call Stage */}
        <div className="duo-card-sub mt-5 flex flex-col items-center p-6 text-center">
          <div
            className={`flex h-20 w-20 items-center justify-center border-2 transition ${
              live.status === 'connected'
                ? live.aiSpeaking
                  ? 'animate-pulse border-duo-green bg-duo-green/15 text-duo-green'
                  : 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                : 'border-duo-line bg-duo-bg text-duo-muted'
            }`}
          >
            {live.status === 'connected' ? (
              live.aiSpeaking ? (
                <Volume2 className="h-8 w-8" />
              ) : (
                <Headphones className="h-8 w-8" />
              )
            ) : (
              <Phone className="h-7 w-7" />
            )}
          </div>

          <div className="mt-3 text-sm font-semibold text-duo-text">
            {live.status === 'idle' && 'Siap Ngobrol Santai dengan AI'}
            {live.status === 'connecting' &&
              'Menyambungkan suara & mikrofon...'}
            {live.status === 'connected' &&
              (live.aiSpeaking
                ? 'AI Tutor sedang berbicara... (kamu bisa memotong kapan saja)'
                : live.vadMode === 'ptt'
                  ? live.pttTalking
                    ? 'Mendengarkan suaramu...'
                    : 'Tahan tombol di bawah untuk bicara'
                  : live.micActive
                    ? 'Mikrofon aktif — langsung ngomong saja'
                    : 'Mikrofon sedang dimute')}
          </div>

          {/* Live Call Duration + Mic-Level Meter */}
          {live.status === 'connected' && (
            <div className="mt-3 w-full max-w-xs space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] font-semibold text-duo-muted">
                <span>{formatStudyDuration(live.durationSeconds, true)}</span>
                <span>
                  Mic:{' '}
                  <b className="tabular-nums text-duo-text">{live.micLevel}%</b>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden bg-duo-line">
                <div
                  className={`h-full transition-all duration-75 ${micMeterColor}`}
                  style={{ width: `${Math.max(4, live.micLevel)}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {live.status === 'idle' ? (
              <button
                type="button"
                onClick={handleStartCall}
                className="duo-btn duo-btn-primary min-w-[220px]"
              >
                <Phone className="h-4 w-4" />
                Mulai Panggilan Suara
              </button>
            ) : (
              <>
                {live.vadMode === 'auto' ? (
                  <button
                    type="button"
                    onClick={live.toggleMic}
                    className={`duo-btn ${
                      live.micActive ? 'duo-btn-blue' : 'duo-btn-yellow'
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
                    className={`duo-btn touch-none select-none ${
                      live.pttTalking ? 'duo-btn-primary' : 'duo-btn-blue'
                    } min-w-[190px]`}
                  >
                    <Mic className="h-4 w-4" />
                    {live.pttTalking
                      ? 'Lepas untuk Kirim'
                      : 'Tahan untuk Bicara'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={live.disconnectCall}
                  className="duo-btn duo-btn-red"
                >
                  <PhoneOff className="h-4 w-4" />
                  Akhiri Panggilan
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Subtitle Panel + Send Summary to Coach AI */}
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-wider text-duo-muted uppercase">
                Live Subtitle Percakapan
              </span>
              {live.status === 'idle' && live.durationSeconds > 0 && (
                <span className="border border-duo-line bg-duo-card-sub px-2 py-0.5 font-mono text-[10px] font-semibold text-duo-muted">
                  {formatStudyDuration(live.durationSeconds, true)}
                </span>
              )}
            </div>

            {live.subtitles.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {live.subtitles.length >= 2 && (sentToCoach ? (
                  <Link
                    href="/coach"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-duo-green/50 bg-duo-green/12 px-3 py-1 text-xs font-semibold text-duo-green"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Tersimpan! Buka Coach AI →
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={sendingToCoach}
                    onClick={() => void handleSendSummaryToCoach()}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-duo-blue/50 bg-duo-blue/12 px-3 py-1 text-xs font-semibold text-duo-blue hover:bg-duo-blue/20 active:scale-[0.98]"
                  >
                    <MessageSquareShare className="h-3.5 w-3.5" />
                    {sendingToCoach
                      ? 'Mengirim ke Coach AI...'
                      : 'Kirim Ringkasan & Koreksi ke /coach'}
                  </button>
                ))}
                {live.status === 'idle' && (
                  <button
                    type="button"
                    onClick={() => {
                      live.clearSubtitles();
                      setSentToCoach(false);
                    }}
                    title="Bersihkan transkrip"
                    className="inline-flex items-center gap-1 rounded-[2px] border border-duo-line px-2 py-1 text-[11px] font-semibold text-duo-muted hover:border-duo-red hover:text-duo-red active:scale-[0.98]"
                  >
                    <Trash2 className="h-3 w-3" /> Bersihkan
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="h-[210px] space-y-2.5 overflow-y-auto border border-duo-line bg-duo-bg p-3.5 text-sm">
            {live.subtitles.length === 0 ? (
              <div className="py-14 text-center text-xs text-duo-muted">
                Transkrip langsung ucapanmu dan balasan AI Tutor akan muncul di
                sini saat panggilan berlangsung.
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
                    className={`max-w-[85%] border px-3 py-2 text-sm leading-relaxed ${
                      s.role === 'user'
                        ? 'border-duo-blue/40 bg-[#162329] font-medium text-duo-text'
                        : 'border-duo-line bg-duo-card text-duo-text'
                    }`}
                  >
                    <span className="mr-1.5 text-[10px] font-semibold tracking-wider uppercase text-duo-blue">
                      {s.role === 'user' ? 'Kamu:' : 'Tutor:'}
                    </span>
                    {s.text}
                  </div>
                </div>
              ))
            )}
            <div ref={subtitleEndRef} />
          </div>

          {live.status === 'connected' && (
            <form onSubmit={handleSendText} className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Atau ketik pesan singkat ke Live Tutor..."
                className="duo-input flex-1 text-sm"
              />
              <button type="submit" className="duo-btn duo-btn-blue px-4">
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
