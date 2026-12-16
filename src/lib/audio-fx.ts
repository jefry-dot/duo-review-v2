'use client';

import { LANGS_VOICE } from '@/types/database';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioContextCtor) {
      audioCtx = new AudioContextCtor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

export function playSoundFx(type: 'correct' | 'wrong' | 'complete') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (type === 'correct' || type === 'complete') {
      const notes =
        type === 'complete'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.18, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.25);
      });
    } else if (type === 'wrong') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.25);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  } catch {
    // Ignore audio context errors on restricted devices
  }
}

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;

function getCachedVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  if (!voicesListenerBound) {
    voicesListenerBound = true;
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        cachedVoices = window.speechSynthesis.getVoices();
      });
    } catch {
      // Ignore on browsers without EventTarget on speechSynthesis
    }
  }
  if (cachedVoices.length === 0) {
    cachedVoices = window.speechSynthesis.getVoices();
  }
  return cachedVoices;
}

/**
 * Picks the most natural-sounding browser voice available (prioritizing Edge Neural / Google
 * online voices over robotic legacy SAPI voices like Microsoft David / Zira).
 */
function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  langTag: string,
  preferSecondary = false
): SpeechSynthesisVoice | undefined {
  const prefix = langTag.slice(0, 2).toLowerCase();
  const matching = voices.filter((v) =>
    v.lang.replace('_', '-').toLowerCase().startsWith(prefix)
  );
  if (!matching.length) return undefined;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    let score = 0;
    if (name.includes('natural')) score += 60;
    if (name.includes('online')) score += 25;
    if (name.includes('google us english') || name.includes('google uk english')) score += 50;
    if (name.includes('google')) score += 35;
    if (name.includes('aria') || name.includes('jenny') || name.includes('guy') || name.includes('samantha')) {
      score += 30;
    }
    if (v.lang.replace('_', '-').toLowerCase() === langTag.toLowerCase()) score += 10;
    // Deprioritize legacy robotic Windows SAPI voices
    if (name.includes('david') || name.includes('zira') || name.includes('mark')) score -= 30;
    return score;
  };

  const ranked = [...matching].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  if (preferSecondary && ranked.length >= 2) return ranked[1];
  return ranked[0];
}

export function speakBrowser(text: string, targetLang?: string, rate = 0.92) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
    return;
  }
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    const isCyrillic = /[\u0400-\u04FF]/.test(text);
    const resolvedLang = isCyrillic ? 'Russian' : targetLang || 'English';
    utterance.lang = LANGS_VOICE[resolvedLang] || 'en-US';
    utterance.rate = rate;

    const matched = pickBestBrowserVoice(getCachedVoices(), utterance.lang);
    if (matched) utterance.voice = matched;
    synth.speak(utterance);
  } catch {
    // Ignore browser speech errors
  }
}

export function stopBrowserSpeech() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
  } catch {
    // Ignore
  }
}

export function speakBrowserAsync(
  text: string,
  targetLang?: string,
  options?: { rate?: number; speaker?: 'user' | 'partner' }
): Promise<void> {
  return new Promise((resolve) => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !text.trim()
    ) {
      resolve();
      return;
    }

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }
      const utterance = new SpeechSynthesisUtterance(text);
      const isCyrillic = /[\u0400-\u04FF]/.test(text);
      const resolvedLang = isCyrillic ? 'Russian' : targetLang || 'English';
      utterance.lang = LANGS_VOICE[resolvedLang] || 'en-US';
      utterance.rate = options?.rate ?? 0.92;

      const matched = pickBestBrowserVoice(
        getCachedVoices(),
        utterance.lang,
        options?.speaker === 'partner'
      );
      if (matched) utterance.voice = matched;

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      utterance.onend = done;
      utterance.onerror = done;
      synth.speak(utterance);
    } catch {
      resolve();
    }
  });
}

// IndexedDB Audio Cache for Gemini TTS so replays cost 0 API quota & play in 0ms
const DB_NAME = 'duo-review-tts-cache';
const STORE_NAME = 'audio-blobs';
let legacyPrunedThisSession = false;

function openTtsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (!legacyPrunedThisSession) {
        legacyPrunedThisSession = true;
        pruneLegacyV1TtsCache(db);
      }
      resolve(db);
    };
    req.onerror = () => resolve(null);
  });
}

/** Lazy one-time cleanup of pre-v2 IndexedDB entries so phone/browser storage stays clean */
function pruneLegacyV1TtsCache(db: IDBDatabase): void {
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      const key = String(cursor.key || '');
      if (!key.startsWith('v2:')) {
        cursor.delete();
      }
      cursor.continue();
    };
  } catch {
    // Best-effort cleanup only
  }
}

export async function getCachedTtsAudio(key: string): Promise<string | null> {
  try {
    const db = await openTtsDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setCachedTtsAudio(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openTtsDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IndexedDB quota errors
  }
}

// ============================================================================
// Global User Voice Preference (Cewek / Cowok) — SSR-safe localStorage store
// ============================================================================

export type TtsVoicePreference = 'female' | 'male';
export type SmartTtsVoice = 'Kore' | 'Puck' | 'Fenrir' | 'Aoede' | 'Zephyr';

const TTS_VOICE_STORAGE_KEY = 'duo_review_tts_voice';
const voicePrefListeners = new Set<() => void>();

export function getTtsVoicePrefServerSnapshot(): TtsVoicePreference {
  return 'female';
}

export function getTtsVoicePrefSnapshot(): TtsVoicePreference {
  if (typeof window === 'undefined') return 'female';
  try {
    return window.localStorage.getItem(TTS_VOICE_STORAGE_KEY) === 'male'
      ? 'male'
      : 'female';
  } catch {
    return 'female';
  }
}

export function subscribeTtsVoicePref(listener: () => void): () => void {
  voicePrefListeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      voicePrefListeners.delete(listener);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === TTS_VOICE_STORAGE_KEY) {
      stopAllSmartAudio();
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    voicePrefListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function setTtsVoicePreference(next: TtsVoicePreference): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TTS_VOICE_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }
  // Stop any currently playing audio immediately so the new voice takes effect cleanly
  stopAllSmartAudio();
  voicePrefListeners.forEach((listener) => listener());
}

export function getPreferredTtsVoice(pref?: TtsVoicePreference): SmartTtsVoice {
  const resolved = pref ?? getTtsVoicePrefSnapshot();
  return resolved === 'male' ? 'Puck' : 'Kore';
}

export function getAlternateTtsVoice(pref?: TtsVoicePreference): SmartTtsVoice {
  const resolved = pref ?? getTtsVoicePrefSnapshot();
  return resolved === 'male' ? 'Kore' : 'Puck';
}

// ============================================================================
// Global Managed Gemini TTS Player (Play / Pause / Resume / Seek / Speed)
// ============================================================================

export interface SmartAudioTurn {
  speaker: string;
  text: string;
  style?: string;
}

export interface SmartAudioSpeaker {
  speaker: string;
  voice: SmartTtsVoice;
}

export interface SmartAudioRequest {
  /** Stable unique cache/player key. If omitted, derived from v2 + voice/speakers + text/turns. */
  key?: string;
  text?: string;
  turns?: SmartAudioTurn[];
  speakers?: SmartAudioSpeaker[];
  voice?: SmartTtsVoice;
  style?: string;
  targetLang?: string;
  rate?: number;
}

export interface SmartAudioSnapshot {
  activeKey: string | null;
  status: 'idle' | 'loading' | 'playing' | 'paused';
  currentTime: number;
  duration: number;
  rate: number;
}

const listeners = new Set<() => void>();
const inflightFetches = new Map<string, Promise<string | null>>();
let activePrefetchCount = 0;
const MAX_CONCURRENT_PREFETCH = 2;

let activeAudio: HTMLAudioElement | null = null;
let activeRequestSeq = 0;
let snapshot: SmartAudioSnapshot = {
  activeKey: null,
  status: 'idle',
  currentTime: 0,
  duration: 0,
  rate: 1,
};

function emitSnapshot(patch: Partial<SmartAudioSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((fn) => fn());
}

export function subscribeSmartAudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSmartAudioSnapshot(): SmartAudioSnapshot {
  return snapshot;
}

export function buildSmartAudioKey(req: SmartAudioRequest): string {
  if (req.key) return req.key;
  if (req.turns && req.turns.length > 0) {
    const speakersSig = (req.speakers || [])
      .map((s) => `${s.speaker.trim().toLowerCase()}=${s.voice}`)
      .sort()
      .join(',');
    const sig = req.turns
      .map((t) => `${t.speaker.trim().toLowerCase()}:${t.text.trim().toLowerCase()}`)
      .join('|');
    return `v2:multi:${speakersSig || 'default'}:${sig}`;
  }
  const voice = req.voice || getPreferredTtsVoice();
  return `v2:single:${voice}:${String(req.text || '').trim().toLowerCase()}`;
}

async function resolveTtsAudioDataUrl(
  req: SmartAudioRequest,
  cacheKey: string
): Promise<string | null> {
  const cached = await getCachedTtsAudio(cacheKey);
  if (cached) return cached;

  const existingPromise = inflightFetches.get(cacheKey);
  if (existingPromise) return existingPromise;

  const resolvedVoice = req.voice || getPreferredTtsVoice();

  const fetchPromise = (async () => {
    try {
      const payload =
        req.turns && req.turns.length > 0
          ? {
              mode: 'multi',
              turns: req.turns,
              ...(req.speakers && req.speakers.length > 0
                ? { speakers: req.speakers }
                : {}),
            }
          : {
              mode: 'single',
              text: String(req.text || '').trim(),
              voice: resolvedVoice,
              ...(req.style ? { style: req.style } : {}),
            };

      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as {
        audioDataUrl?: string;
      } | null;
      const url = data?.audioDataUrl || null;
      if (url) {
        await setCachedTtsAudio(cacheKey, url);
      }
      return url;
    } catch {
      return null;
    } finally {
      inflightFetches.delete(cacheKey);
    }
  })();

  inflightFetches.set(cacheKey, fetchPromise);
  return fetchPromise;
}

export function prefetchSmartAudio(req: SmartAudioRequest): void {
  if (typeof window === 'undefined') return;
  const hasContent = Boolean(req.text?.trim() || (req.turns && req.turns.length));
  if (!hasContent) return;
  const cacheKey = buildSmartAudioKey(req);
  if (inflightFetches.has(cacheKey)) return;
  if (activePrefetchCount >= MAX_CONCURRENT_PREFETCH) return;

  activePrefetchCount += 1;
  void resolveTtsAudioDataUrl(req, cacheKey).finally(() => {
    activePrefetchCount = Math.max(0, activePrefetchCount - 1);
  });
}

function cleanupActiveAudioElement() {
  if (!activeAudio) return;
  try {
    activeAudio.pause();
    activeAudio.onended = null;
    activeAudio.ontimeupdate = null;
    activeAudio.onloadedmetadata = null;
    activeAudio.onerror = null;
    activeAudio.src = '';
  } catch {
    // Ignore
  }
  activeAudio = null;
}

export function stopAllSmartAudio() {
  activeRequestSeq += 1;
  cleanupActiveAudioElement();
  stopBrowserSpeech();
  emitSnapshot({
    activeKey: null,
    status: 'idle',
    currentTime: 0,
    duration: 0,
  });
}

export function seekSmartAudio(key: string, nextTimeSec: number) {
  if (snapshot.activeKey !== key || !activeAudio) return;
  const dur = Number.isFinite(activeAudio.duration) ? activeAudio.duration : 0;
  const clamped = Math.max(0, Math.min(nextTimeSec, dur || 0));
  activeAudio.currentTime = clamped;
  emitSnapshot({ currentTime: clamped });
}

export function restartSmartAudio(key: string) {
  if (snapshot.activeKey !== key || !activeAudio) return;
  activeAudio.currentTime = 0;
  activeAudio.playbackRate = snapshot.rate;
  void activeAudio.play().catch(() => undefined);
  emitSnapshot({ status: 'playing', currentTime: 0 });
}

export function setSmartAudioRate(nextRate: number) {
  const safeRate = Math.max(0.6, Math.min(1.35, nextRate));
  if (activeAudio) {
    activeAudio.playbackRate = safeRate;
  }
  emitSnapshot({ rate: safeRate });
}

export async function playSmartAudio(req: SmartAudioRequest): Promise<void> {
  if (typeof window === 'undefined') return;
  const key = buildSmartAudioKey(req);
  // Idempotent play for auto-play hooks: never cancel/pause if already loading or playing this clip
  if (
    snapshot.activeKey === key &&
    (snapshot.status === 'loading' || snapshot.status === 'playing')
  ) {
    return;
  }
  await toggleSmartAudio({ ...req, key });
}

export async function toggleSmartAudio(req: SmartAudioRequest): Promise<void> {
  if (typeof window === 'undefined') return;
  const key = buildSmartAudioKey(req);
  const desiredRate = req.rate ?? snapshot.rate ?? 1;

  // Toggle Pause / Resume when clicking the currently active audio clip
  if (snapshot.activeKey === key && activeAudio) {
    if (snapshot.status === 'playing') {
      activeAudio.pause();
      emitSnapshot({
        status: 'paused',
        currentTime: activeAudio.currentTime || 0,
      });
      return;
    }
    if (snapshot.status === 'paused') {
      activeAudio.playbackRate = desiredRate;
      if (
        Number.isFinite(activeAudio.duration) &&
        activeAudio.currentTime >= activeAudio.duration - 0.08
      ) {
        activeAudio.currentTime = 0;
      }
      try {
        await activeAudio.play();
        emitSnapshot({ status: 'playing', rate: desiredRate });
      } catch {
        emitSnapshot({ status: 'paused' });
      }
      return;
    }
  }

  // If this exact key is already loading, cancel it cleanly
  if (snapshot.activeKey === key && snapshot.status === 'loading') {
    stopAllSmartAudio();
    return;
  }

  // Switch to new audio clip
  const seq = ++activeRequestSeq;
  cleanupActiveAudioElement();
  stopBrowserSpeech();
  emitSnapshot({
    activeKey: key,
    status: 'loading',
    currentTime: 0,
    duration: 0,
    rate: desiredRate,
  });

  const dataUrl = await resolveTtsAudioDataUrl(req, key);
  if (seq !== activeRequestSeq) return;

  if (!dataUrl) {
    // Graceful fallback to best available browser voice if Gemini TTS fails/offline
    emitSnapshot({
      activeKey: null,
      status: 'idle',
      currentTime: 0,
      duration: 0,
    });
    const fallbackText =
      req.text?.trim() ||
      (req.turns || []).map((t) => t.text).join('. ');
    if (fallbackText) {
      speakBrowser(fallbackText, req.targetLang, desiredRate);
    }
    return;
  }

  const audio = new Audio(dataUrl);
  audio.playbackRate = desiredRate;
  activeAudio = audio;

  audio.onloadedmetadata = () => {
    if (seq !== activeRequestSeq) return;
    emitSnapshot({
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    });
  };

  audio.ontimeupdate = () => {
    if (seq !== activeRequestSeq) return;
    emitSnapshot({
      currentTime: audio.currentTime || 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : snapshot.duration,
    });
  };

  audio.onended = () => {
    if (seq !== activeRequestSeq) return;
    emitSnapshot({
      status: 'paused',
      currentTime: Number.isFinite(audio.duration) ? audio.duration : 0,
    });
  };

  audio.onerror = () => {
    if (seq !== activeRequestSeq) return;
    cleanupActiveAudioElement();
    emitSnapshot({
      activeKey: null,
      status: 'idle',
      currentTime: 0,
      duration: 0,
    });
  };

  try {
    await audio.play();
    if (seq !== activeRequestSeq) return;
    emitSnapshot({
      status: 'playing',
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      rate: desiredRate,
    });
  } catch {
    if (seq !== activeRequestSeq) return;
    emitSnapshot({ status: 'paused' });
  }
}
