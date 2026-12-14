'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { Mic, MicOff, Phone, PhoneOff, Send } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';

type ScenarioId = 'daily' | 'interview' | 'toefl' | 'vocab_review';

const SCENARIOS: Array<{ id: ScenarioId; emoji: string; label: string; desc: string }> = [
  {
    id: 'daily',
    emoji: '☕',
    label: 'Daily Conversation',
    desc: 'Ngobrol santai sehari-hari agar lidah luwes',
  },
  {
    id: 'interview',
    emoji: '💼',
    label: 'Job / Scholarship Interview',
    desc: 'Simulasi wawancara kerja atau beasiswa LPDP',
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

interface LiveSubtitle {
  id: string;
  role: 'user' | 'model';
  text: string;
}

function int16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function downsampleTo16kPcm(input: Float32Array, sourceRate: number): Int16Array {
  if (sourceRate === 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = sourceRate / 16000;
  const newLength = Math.floor(input.length / ratio);
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : 0;
    const s = Math.max(-1, Math.min(1, sample));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function base64Pcm24kToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const count = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function LiveVoiceTutorClient() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [scenario, setScenario] = useState<ScenarioId>('daily');
  const [vadMode, setVadMode] = useState<'auto' | 'ptt'>('auto');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [micActive, setMicActive] = useState(true);
  const [pttTalking, setPttTalking] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [subtitles, setSubtitles] = useState<LiveSubtitle[]>([]);
  const [textInput, setTextInput] = useState('');

  // Mutable live audio/session refs
  const sessionRef = useRef<Awaited<
    ReturnType<GoogleGenAI['live']['connect']>
  > | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | ScriptProcessorNode | null>(
    null
  );
  const silentGainRef = useRef<GainNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef<number>(0);
  const callIdRef = useRef<number>(0);

  const micActiveRef = useRef(true);
  const vadModeRef = useRef<'auto' | 'ptt'>('auto');
  const pttTalkingRef = useRef(false);

  useEffect(() => {
    micActiveRef.current = micActive;
  }, [micActive]);

  useEffect(() => {
    vadModeRef.current = vadMode;
  }, [vadMode]);

  useEffect(() => {
    pttTalkingRef.current = pttTalking;
  }, [pttTalking]);

  const stopAllPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    }
    setAiSpeaking(false);
  }, []);

  const schedulePcm24kAudio = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const floatData = base64Pcm24kToFloat32(base64Data);
    if (!floatData.length) return;

    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.copyToChannel(new Float32Array(floatData), 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.01, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setAiSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setAiSpeaking(false);
      }
    };

    source.start(startAt);
  }, []);

  const appendSubtitle = useCallback(
    (role: 'user' | 'model', chunk: string, separate = false) => {
      const clean = chunk;
      if (!clean) return;
      setSubtitles((prev) => {
        const last = prev[prev.length - 1];
        if (!separate && last && last.role === role) {
          return [
            ...prev.slice(0, -1),
            { ...last, text: `${last.text}${clean}` },
          ];
        }
        return [
          ...prev.slice(-30),
          { id: `${Date.now()}-${Math.random()}`, role, text: clean },
        ];
      });
    },
    []
  );

  const disconnectCall = useCallback(() => {
    // Invalidate any in-flight startCall() promise so hung-up connecting calls never turn into zombies
    callIdRef.current += 1;
    stopAllPlayback();

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (sessionRef.current) {
      try {
        sessionRef.current.close();
      } catch {
        // Ignore
      }
      sessionRef.current = null;
    }

    pttTalkingRef.current = false;
    setStatus('idle');
    setPttTalking(false);
  }, [stopAllPlayback]);

  useEffect(() => {
    return () => disconnectCall();
  }, [disconnectCall]);

  const startCall = async () => {
    if (status !== 'idle') return;
    const callId = ++callIdRef.current;
    setStatus('connecting');
    setSubtitles([]);

    try {
      // 1. Create & unlock AudioContexts synchronously inside the user click gesture (critical for Safari/iOS)
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const outCtx = new AudioContextCtor({ sampleRate: 24000 });
      outputCtxRef.current = outCtx;
      nextPlayTimeRef.current = outCtx.currentTime;
      void outCtx.resume().catch(() => undefined);

      const inCtx = new AudioContextCtor({ sampleRate: 16000 });
      inputCtxRef.current = inCtx;
      void inCtx.resume().catch(() => undefined);

      // 2. Request microphone
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      if (callId !== callIdRef.current) {
        micStream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = micStream;

      // 3. Mint Ephemeral Token from our authenticated server endpoint
      const tokenRes = await fetch('/api/ai/live-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario, voice: 'Puck' }),
      });
      const tokenData = await tokenRes.json();
      if (callId !== callIdRef.current) return;
      if (!tokenRes.ok || !tokenData.token) {
        throw new Error(
          tokenData.error || 'Gagal mendapatkan Ephemeral Token Live API.'
        );
      }

      // Ensure both contexts are running before connecting streams
      if (inCtx.state === 'suspended') await inCtx.resume();
      if (outCtx.state === 'suspended') await outCtx.resume();
      if (callId !== callIdRef.current) return;

      // 4. Connect directly to Gemini 3.8 Live over WebSocket using Ephemeral Token
      const ai = new GoogleGenAI({
        httpOptions: { apiVersion: 'v1beta' },
        apiKey: String(tokenData.token),
      });

      const session = await ai.live.connect({
        model: String(tokenData.model || 'gemini-3.8-live'),
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            if (callId !== callIdRef.current) return;
            setStatus('connected');
            toast('📞 Tersambung ke Gemini 3.8 Live Tutor! Mulai bicara sekarang.');
          },
          onmessage: (msg: LiveServerMessage) => {
            if (callId !== callIdRef.current) return;
            const content = msg.serverContent;
            if (!content) return;

            if (content.interrupted) {
              stopAllPlayback();
            }

            if (content.modelTurn?.parts) {
              for (const part of content.modelTurn.parts) {
                if (part.inlineData?.data) {
                  schedulePcm24kAudio(part.inlineData.data);
                }
              }
            }

            if (content.inputTranscription?.text) {
              appendSubtitle('user', content.inputTranscription.text);
            }
            if (content.outputTranscription?.text) {
              appendSubtitle('model', content.outputTranscription.text);
            }
          },
          onerror: () => {
            if (callId === callIdRef.current) {
              toast('Koneksi Live Voice mengalami gangguan.');
            }
          },
          onclose: () => {
            if (callId === callIdRef.current) {
              disconnectCall();
            }
          },
        },
      });

      if (callId !== callIdRef.current) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        return;
      }

      sessionRef.current = session;

      // 5. Stream buffered 16kHz PCM audio frames (~128ms chunks) via AudioWorklet + muted GainNode sink
      const source = inCtx.createMediaStreamSource(micStream);
      const silentGain = inCtx.createGain();
      silentGain.gain.value = 0;
      silentGain.connect(inCtx.destination);
      silentGainRef.current = silentGain;

      const sendPcmChunk = (floatChunk: Float32Array) => {
        if (callId !== callIdRef.current) return;
        const shouldSend =
          vadModeRef.current === 'auto'
            ? micActiveRef.current
            : pttTalkingRef.current;
        if (!shouldSend || !sessionRef.current) return;

        const pcm16 = downsampleTo16kPcm(floatChunk, inCtx.sampleRate);
        if (!pcm16.length) return;
        sessionRef.current.sendRealtimeInput({
          audio: {
            data: int16ToBase64(pcm16),
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      };

      if (inCtx.audioWorklet) {
        const workletCode = `
          class PcmCaptureProcessor extends AudioWorkletProcessor {
            constructor() {
              super();
              this.buffer = new Float32Array(2048);
              this.offset = 0;
            }
            process(inputs) {
              const ch = inputs[0]?.[0];
              if (ch && ch.length) {
                let i = 0;
                while (i < ch.length) {
                  const copyLen = Math.min(this.buffer.length - this.offset, ch.length - i);
                  this.buffer.set(ch.subarray(i, i + copyLen), this.offset);
                  this.offset += copyLen;
                  i += copyLen;
                  if (this.offset >= this.buffer.length) {
                    this.port.postMessage(this.buffer.slice());
                    this.offset = 0;
                  }
                }
              }
              return true;
            }
          }
          registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
        `;
        const blobUrl = URL.createObjectURL(
          new Blob([workletCode], { type: 'application/javascript' })
        );
        try {
          await inCtx.audioWorklet.addModule(blobUrl);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
        if (callId !== callIdRef.current) return;

        const node = new AudioWorkletNode(inCtx, 'pcm-capture-processor');
        node.port.onmessage = (ev) => {
          sendPcmChunk(ev.data as Float32Array);
        };
        source.connect(node);
        node.connect(silentGain);
        workletNodeRef.current = node;
      } else {
        const processor = inCtx.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (ev) => {
          sendPcmChunk(ev.inputBuffer.getChannelData(0));
        };
        source.connect(processor);
        processor.connect(silentGain);
        workletNodeRef.current = processor;
      }

      // Trigger friendly AI greeting to kick off the call
      session.sendRealtimeInput({
        text: `Hi! Let's start our ${scenario} speaking practice session in ${profile.target_lang}. Please greet me briefly first.`,
      });
    } catch (err) {
      if (callId === callIdRef.current) {
        disconnectCall();
        toast(
          err instanceof Error
            ? err.message
            : 'Gagal memulai panggilan Live Voice. Cek izin mikrofon & GEMINI_API_KEYS.',
          4500
        );
      }
    }
  };

  const handlePttPress = () => {
    pttTalkingRef.current = true;
    setPttTalking(true);
  };

  const handlePttRelease = () => {
    if (!pttTalkingRef.current) return;
    pttTalkingRef.current = false;
    setPttTalking(false);
    if (sessionRef.current) {
      sessionRef.current.sendRealtimeInput({ audioStreamEnd: true });
    }
  };

  const sendTextPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || !sessionRef.current) return;
    const msg = textInput.trim();
    setTextInput('');
    appendSubtitle('user', msg, true);
    sessionRef.current.sendRealtimeInput({ text: msg });
  };

  return (
    <div className="space-y-4">
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="rounded-full border border-duo-green/45 bg-duo-green/12 px-2.5 py-0.5 text-[11px] font-black text-duo-green">
              ⚡ Gemini 3.8 Live · Bidirectional Voice WebSocket
            </span>
            <h2 className="mt-1.5 text-lg font-black text-duo-text">
              📞 Live Voice Tutor ({profile.target_lang})
            </h2>
            <p className="text-xs text-duo-muted">
              Teleponan 2 arah real-time pakai Ephemeral Token (API Key aman di server). Disarankan pakai earphone agar tidak echo!
            </p>
          </div>

          <div className="flex rounded-xl border border-duo-line bg-duo-bg p-1 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setVadMode('auto')}
              className={`rounded-lg px-2.5 py-1.5 transition ${
                vadMode === 'auto'
                  ? 'bg-duo-blue text-white'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              Auto VAD
            </button>
            <button
              type="button"
              onClick={() => {
                if (vadMode === 'auto' && sessionRef.current && micActiveRef.current) {
                  sessionRef.current.sendRealtimeInput({ audioStreamEnd: true });
                }
                vadModeRef.current = 'ptt';
                setVadMode('ptt');
              }}
              className={`rounded-lg px-2.5 py-1.5 transition ${
                vadMode === 'ptt'
                  ? 'bg-duo-blue text-white'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              Push-to-Talk
            </button>
          </div>
        </div>

        {/* Roleplay Scenarios */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              disabled={status !== 'idle'}
              onClick={() => setScenario(sc.id)}
              className={`rounded-xl border-2 p-3 text-left transition ${
                scenario === sc.id
                  ? 'border-duo-blue bg-duo-blue/15'
                  : 'border-duo-line bg-duo-card-sub hover:border-duo-blue/50'
              } ${status !== 'idle' ? 'opacity-60' : ''}`}
            >
              <div className="text-sm font-black text-duo-text">
                {sc.emoji} {sc.label}
              </div>
              <div className="mt-0.5 text-xs text-duo-muted">{sc.desc}</div>
            </button>
          ))}
        </div>

        {/* Live Call Stage */}
        <div className="duo-card-sub mt-5 flex flex-col items-center p-6 text-center">
          <div
            className={`flex h-24 w-24 items-center justify-center rounded-full border-4 text-4xl transition ${
              status === 'connected'
                ? aiSpeaking
                  ? 'animate-pulse border-duo-green bg-duo-green/20 shadow-[0_0_28px_rgba(88,204,2,0.4)]'
                  : 'border-duo-blue bg-duo-blue/15'
                : 'border-duo-line bg-duo-bg'
            }`}
          >
            {status === 'connected' ? (aiSpeaking ? '🗣️' : '🎧') : '🦉'}
          </div>

          <div className="mt-3 text-sm font-black text-duo-text">
            {status === 'idle' && 'Siap Teleponan dengan AI Tutor'}
            {status === 'connecting' && 'Menyambungkan Ephemeral Token & Mikrofon...'}
            {status === 'connected' &&
              (aiSpeaking
                ? 'AI Tutor sedang berbicara... (kamu bisa memotong kapan saja)'
                : vadMode === 'ptt'
                  ? pttTalking
                    ? '🎙️ Mendengarkan suaramu...'
                    : 'Tahan tombol di bawah untuk bicara'
                  : micActive
                    ? '🎙️ Mikrofon aktif — langsung ngomong saja!'
                    : '🔇 Mikrofon sedang dimute')}
          </div>

          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {status === 'idle' ? (
              <button
                type="button"
                onClick={() => void startCall()}
                className="duo-btn duo-btn-primary min-w-[220px]"
              >
                <Phone className="h-4 w-4" />
                Mulai Panggilan Suara
              </button>
            ) : (
              <>
                {vadMode === 'auto' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !micActive;
                      setMicActive(next);
                      if (!next && sessionRef.current) {
                        sessionRef.current.sendRealtimeInput({
                          audioStreamEnd: true,
                        });
                      }
                    }}
                    className={`duo-btn ${
                      micActive ? 'duo-btn-blue' : 'duo-btn-yellow'
                    }`}
                  >
                    {micActive ? (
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
                    onPointerDown={handlePttPress}
                    onPointerUp={handlePttRelease}
                    onPointerCancel={handlePttRelease}
                    onPointerLeave={handlePttRelease}
                    className={`duo-btn touch-none select-none ${
                      pttTalking ? 'duo-btn-primary' : 'duo-btn-blue'
                    } min-w-[190px]`}
                  >
                    <Mic className="h-4 w-4" />
                    {pttTalking ? 'Lepas untuk Kirim' : 'Tahan untuk Bicara'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={disconnectCall}
                  className="duo-btn duo-btn-red"
                >
                  <PhoneOff className="h-4 w-4" />
                  Akhiri Panggilan
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Subtitle Panel */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-extrabold text-duo-muted uppercase">
            💬 Live Subtitle Percakapan
          </div>
          <div className="h-[210px] space-y-2.5 overflow-y-auto rounded-2xl border border-duo-line bg-duo-bg p-3.5 text-sm">
            {subtitles.length === 0 ? (
              <div className="py-14 text-center text-xs text-duo-muted">
                Transkrip langsung ucapanmu dan balasan AI Tutor akan muncul di sini saat panggilan berlangsung.
              </div>
            ) : (
              subtitles.map((s) => (
                <div
                  key={s.id}
                  className={`flex ${
                    s.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${
                      s.role === 'user'
                        ? 'bg-duo-blue font-bold text-white'
                        : 'border border-duo-line bg-duo-card text-duo-text'
                    }`}
                  >
                    <span className="mr-1.5 text-[10px] font-black uppercase opacity-75">
                      {s.role === 'user' ? 'Kamu:' : 'Tutor:'}
                    </span>
                    {s.text}
                  </div>
                </div>
              ))
            )}
          </div>

          {status === 'connected' && (
            <form onSubmit={sendTextPrompt} className="mt-2.5 flex gap-2">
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
