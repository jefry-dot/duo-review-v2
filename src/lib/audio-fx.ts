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

export function speakBrowser(text: string, targetLang?: string, rate = 0.9) {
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

    const voices = getCachedVoices();
    const prefix = utterance.lang.slice(0, 2).toLowerCase();
    const matched = voices.find((v) =>
      v.lang.replace('_', '-').toLowerCase().startsWith(prefix)
    );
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

      const voices = getCachedVoices();
      const prefix = utterance.lang.slice(0, 2).toLowerCase();
      const matchingVoices = voices.filter((v) =>
        v.lang.replace('_', '-').toLowerCase().startsWith(prefix)
      );

      if (options?.speaker === 'partner') {
        if (matchingVoices.length >= 2) {
          utterance.voice = matchingVoices[1];
        } else if (matchingVoices[0]) {
          utterance.voice = matchingVoices[0];
          utterance.pitch = 1.1;
        }
      } else if (matchingVoices[0]) {
        utterance.voice = matchingVoices[0];
        utterance.pitch = 0.96;
      }

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      utterance.onend = done;
      utterance.onerror = done;
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

// IndexedDB Audio Cache for Gemini 3.8 TTS so replays cost 0 API quota
const DB_NAME = 'duo-review-tts-cache';
const STORE_NAME = 'audio-blobs';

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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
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
