'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';

export type LiveScenarioId =
  | 'daily'
  | 'standup'
  | 'interview'
  | 'toefl'
  | 'vocab_review'
  | 'dialog_script';

export interface LiveDialogScriptLine {
  speaker: 'user' | 'partner';
  english: string;
  indonesian?: string;
}

export interface LiveSubtitle {
  id: string;
  role: 'user' | 'model';
  text: string;
}

export type LiveStatus = 'idle' | 'connecting' | 'connected';
export type LiveVadMode = 'auto' | 'ptt';

interface UseGeminiLiveSessionOptions {
  targetLang: string;
  onNotify?: (message: string, durationMs?: number) => void;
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

function downsampleTo16kPcm(
  input: Float32Array,
  sourceRate: number
): Int16Array {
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

function computeRmsLevel(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    sumSq += s * s;
    count++;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, count));
  return Math.min(100, Math.round(Math.pow(Math.min(1, rms * 3.8), 0.72) * 100));
}

export function useGeminiLiveSession({
  targetLang,
  onNotify,
}: UseGeminiLiveSessionOptions) {
  const [vadMode, setVadModeState] = useState<LiveVadMode>('auto');
  const [status, setStatus] = useState<LiveStatus>('idle');
  const [micActive, setMicActive] = useState(true);
  const [pttTalking, setPttTalking] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [subtitles, setSubtitles] = useState<LiveSubtitle[]>([]);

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
  const lastLevelTsRef = useRef<number>(0);
  const notifyRef = useRef(onNotify);

  const statusRef = useRef<LiveStatus>('idle');
  const micActiveRef = useRef(true);
  const vadModeRef = useRef<LiveVadMode>('auto');
  const pttTalkingRef = useRef(false);

  useEffect(() => {
    notifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    micActiveRef.current = micActive;
  }, [micActive]);

  useEffect(() => {
    vadModeRef.current = vadMode;
  }, [vadMode]);

  useEffect(() => {
    pttTalkingRef.current = pttTalking;
  }, [pttTalking]);

  // Call duration timer while connected
  useEffect(() => {
    if (status !== 'connected') return;
    const id = window.setInterval(() => {
      setDurationSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const safeSendRealtimeInput = useCallback(
    (payload: Parameters<NonNullable<typeof sessionRef.current>['sendRealtimeInput']>[0]) => {
      if (!sessionRef.current) return false;
      try {
        sessionRef.current.sendRealtimeInput(payload);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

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
      if (!chunk) return;
      setSubtitles((prev) => {
        const last = prev[prev.length - 1];
        if (!separate && last && last.role === role) {
          return [
            ...prev.slice(0, -1),
            { ...last, text: `${last.text}${chunk}` },
          ];
        }
        return [
          ...prev.slice(-40),
          { id: `${Date.now()}-${Math.random()}`, role, text: chunk },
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
    statusRef.current = 'idle';
    setStatus('idle');
    setPttTalking(false);
    setMicLevel(0);
  }, [stopAllPlayback]);

  useEffect(() => {
    return () => disconnectCall();
  }, [disconnectCall]);

  const startCall = useCallback(
    async (
      scenario: LiveScenarioId,
      voice = 'Puck',
      options?: {
        logId?: string;
        useDuolingoContext?: boolean;
        dialogTitle?: string;
        dialogScript?: LiveDialogScriptLine[];
        initialKickoffText?: string;
      }
    ) => {
      if (statusRef.current !== 'idle') return;
      const callId = ++callIdRef.current;
      statusRef.current = 'connecting';
      setStatus('connecting');
      micActiveRef.current = true;
      setMicActive(true);
      setSubtitles([]);
      setDurationSeconds(0);
      setMicLevel(0);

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
          body: JSON.stringify({
            scenario,
            voice,
            ...(options?.logId ? { logId: options.logId } : {}),
            ...(typeof options?.useDuolingoContext === 'boolean'
              ? { useDuolingoContext: options.useDuolingoContext }
              : {}),
            ...(options?.dialogTitle ? { dialogTitle: options.dialogTitle } : {}),
            ...(options?.dialogScript?.length
              ? { dialogScript: options.dialogScript }
              : {}),
          }),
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
              statusRef.current = 'connected';
              setStatus('connected');
              notifyRef.current?.(
                scenario === 'dialog_script'
                  ? 'Tersambung! Mulai ngomong sesuai alur dialogmu.'
                  : 'Tersambung ke Live Voice Tutor! Mulai bicara sekarang.'
              );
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
                notifyRef.current?.('Koneksi Live Voice mengalami gangguan.');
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

          // Throttled live RMS Mic-Level Meter (~12fps)
          const nowTs = performance.now();
          if (nowTs - lastLevelTsRef.current >= 80) {
            lastLevelTsRef.current = nowTs;
            setMicLevel(shouldSend ? computeRmsLevel(floatChunk) : 0);
          }

          if (!shouldSend || !sessionRef.current) return;

          const pcm16 = downsampleTo16kPcm(floatChunk, inCtx.sampleRate);
          if (!pcm16.length) return;
          safeSendRealtimeInput({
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

        // Trigger friendly AI greeting or roleplay opener to kick off the call
        const kickoffText =
          options?.initialKickoffText ||
          (scenario === 'dialog_script'
            ? options?.dialogScript?.[0]?.speaker === 'partner'
              ? `We are starting the roleplay voice call now. Open immediately with your first Partner line in ${targetLang}.`
              : `We are starting the roleplay voice call now. Say one super brief friendly opener like "Hey! Ready whenever you are, go ahead!" and wait for me to speak my first line.`
            : `Hi! Let's start our ${scenario} speaking practice session in ${targetLang}. Please greet me briefly first.`);

        safeSendRealtimeInput({
          text: kickoffText,
        });
      } catch (err) {
        if (callId === callIdRef.current) {
          disconnectCall();
          notifyRef.current?.(
            err instanceof Error
              ? err.message
              : 'Gagal memulai panggilan Live Voice. Cek izin mikrofon & GEMINI_API_KEYS.',
            4500
          );
        }
      }
    },
    [
      appendSubtitle,
      disconnectCall,
      safeSendRealtimeInput,
      schedulePcm24kAudio,
      stopAllPlayback,
      targetLang,
    ]
  );

  const setVadMode = useCallback((nextMode: LiveVadMode) => {
    if (
      nextMode === 'ptt' &&
      vadModeRef.current === 'auto' &&
      sessionRef.current &&
      micActiveRef.current
    ) {
      safeSendRealtimeInput({ audioStreamEnd: true });
    }
    vadModeRef.current = nextMode;
    setVadModeState(nextMode);
    if (nextMode === 'ptt') {
      setMicLevel(0);
    }
  }, [safeSendRealtimeInput]);

  const toggleMic = useCallback(() => {
    const next = !micActiveRef.current;
    micActiveRef.current = next;
    setMicActive(next);
    if (!next) {
      setMicLevel(0);
      safeSendRealtimeInput({ audioStreamEnd: true });
    }
  }, [safeSendRealtimeInput]);

  const startPtt = useCallback(() => {
    pttTalkingRef.current = true;
    setPttTalking(true);
  }, []);

  const stopPtt = useCallback(() => {
    if (!pttTalkingRef.current) return;
    pttTalkingRef.current = false;
    setPttTalking(false);
    setMicLevel(0);
    safeSendRealtimeInput({ audioStreamEnd: true });
  }, [safeSendRealtimeInput]);

  const sendTextMessage = useCallback(
    (rawText: string) => {
      const msg = rawText.trim();
      if (!msg || !sessionRef.current) return false;
      if (!safeSendRealtimeInput({ text: msg })) return false;
      appendSubtitle('user', msg, true);
      return true;
    },
    [appendSubtitle, safeSendRealtimeInput]
  );

  const clearSubtitles = useCallback(() => {
    setSubtitles([]);
    setDurationSeconds(0);
  }, []);

  return {
    status,
    vadMode,
    micActive,
    pttTalking,
    aiSpeaking,
    micLevel,
    durationSeconds,
    subtitles,
    startCall,
    disconnectCall,
    setVadMode,
    toggleMic,
    startPtt,
    stopPtt,
    sendTextMessage,
    clearSubtitles,
  };
}
