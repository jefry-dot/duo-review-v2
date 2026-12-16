'use client';

import React, { useSyncExternalStore } from 'react';
import { Loader2, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import {
  buildSmartAudioKey,
  getPreferredTtsVoice,
  getSmartAudioSnapshot,
  getTtsVoicePrefServerSnapshot,
  getTtsVoicePrefSnapshot,
  prefetchSmartAudio,
  restartSmartAudio,
  seekSmartAudio,
  setSmartAudioRate,
  subscribeSmartAudio,
  subscribeTtsVoicePref,
  toggleSmartAudio,
  type SmartAudioSnapshot,
  type SmartAudioSpeaker,
  type SmartAudioTurn,
  type SmartTtsVoice,
} from '@/lib/audio-fx';

const SERVER_SNAPSHOT: SmartAudioSnapshot = {
  activeKey: null,
  status: 'idle',
  currentTime: 0,
  duration: 0,
  rate: 1,
};

function useSmartAudioState(): SmartAudioSnapshot {
  return useSyncExternalStore(
    subscribeSmartAudio,
    getSmartAudioSnapshot,
    () => SERVER_SNAPSHOT
  );
}

function usePreferredVoice(): SmartTtsVoice {
  const pref = useSyncExternalStore(
    subscribeTtsVoicePref,
    getTtsVoicePrefSnapshot,
    getTtsVoicePrefServerSnapshot
  );
  return getPreferredTtsVoice(pref);
}

function formatAudioTime(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface SmartAudioButtonProps {
  text: string;
  targetLang?: string;
  voice?: SmartTtsVoice;
  style?: string;
  size?: 'xs' | 'sm' | 'md';
  label?: string;
  showSlowToggle?: boolean;
  className?: string;
  title?: string;
}

export function SmartAudioButton({
  text,
  targetLang = 'English',
  voice,
  style,
  size = 'sm',
  label,
  showSlowToggle = false,
  className = '',
  title,
}: SmartAudioButtonProps) {
  const audio = useSmartAudioState();
  const preferredVoice = usePreferredVoice();
  const resolvedVoice = voice || preferredVoice;
  const cleanText = String(text || '').trim();
  const audioKey = buildSmartAudioKey({ text: cleanText, voice: resolvedVoice });

  const isMine = audio.activeKey === audioKey;
  const isLoading = isMine && audio.status === 'loading';
  const isPlaying = isMine && audio.status === 'playing';
  const isPausedMid =
    isMine &&
    audio.status === 'paused' &&
    audio.duration > 0 &&
    audio.currentTime > 0.05 &&
    audio.currentTime < audio.duration - 0.12;

  const sizeCls = label
    ? 'h-8 px-2.5 gap-1.5 text-xs font-medium'
    : size === 'xs'
      ? 'h-6 w-6'
      : size === 'md'
        ? 'h-9 w-9'
        : 'h-7 w-7';

  const iconCls = size === 'xs' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  const stateCls = isPlaying
    ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
    : isPausedMid
      ? 'border-duo-yellow/60 bg-duo-yellow/12 text-duo-yellow'
      : isLoading
        ? 'border-duo-blue/45 bg-duo-blue/10 text-duo-blue'
        : 'border-duo-line bg-duo-card-sub text-duo-blue hover:border-duo-blue';

  const resolvedTitle = isLoading
    ? 'Menyiapkan suara natural...'
    : isPlaying
      ? 'Jeda audio'
      : isPausedMid
        ? 'Lanjutkan audio'
        : title || 'Dengar suara natural';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!cleanText) return;
    const liveVoice = voice || getPreferredTtsVoice();
    void toggleSmartAudio({
      key: buildSmartAudioKey({ text: cleanText, voice: liveVoice }),
      text: cleanText,
      voice: liveVoice,
      style,
      targetLang,
    });
  };

  const handleToggleRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextRate = audio.rate < 0.95 ? 1 : 0.8;
    setSmartAudioRate(nextRate);
  };

  const handlePrewarm = () => {
    if (!cleanText || isMine) return;
    const liveVoice = voice || getPreferredTtsVoice();
    prefetchSmartAudio({
      key: buildSmartAudioKey({ text: cleanText, voice: liveVoice }),
      text: cleanText,
      voice: liveVoice,
      style,
      targetLang,
    });
  };

  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={handleClick}
        onMouseEnter={handlePrewarm}
        className={`inline-flex shrink-0 items-center justify-center rounded-[2px] border transition active:scale-[0.98] ${sizeCls} ${stateCls} ${className}`}
        title={resolvedTitle}
        aria-label={resolvedTitle}
      >
        {isLoading ? (
          <Loader2 className={`${iconCls} animate-spin`} />
        ) : isPlaying ? (
          <Pause className={iconCls} />
        ) : isPausedMid ? (
          <Play className={`${iconCls} fill-current`} />
        ) : (
          <Volume2 className={iconCls} />
        )}
        {label && (
          <span>
            {isLoading
              ? 'Memuat...'
              : isPlaying
                ? 'Jeda'
                : isPausedMid
                  ? 'Lanjut'
                  : label}
          </span>
        )}
      </button>

      {showSlowToggle && (isPlaying || isPausedMid) && (
        <button
          type="button"
          onClick={handleToggleRate}
          className={`inline-flex h-7 items-center rounded-[2px] border px-1.5 font-mono text-[10px] font-semibold transition active:scale-[0.98] ${
            audio.rate < 0.95
              ? 'border-duo-yellow/60 bg-duo-yellow/12 text-duo-yellow'
              : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
          }`}
          title="Ubah kecepatan suara (0.8x pelan / 1x normal)"
        >
          {audio.rate < 0.95 ? '0.8x' : '1x'}
        </button>
      )}
    </span>
  );
}

interface SmartAudioPlayerBarProps {
  text?: string;
  turns?: SmartAudioTurn[];
  speakers?: SmartAudioSpeaker[];
  cacheKey?: string;
  targetLang?: string;
  voice?: SmartTtsVoice;
  style?: string;
  playLabel?: string;
  className?: string;
}

export function SmartAudioPlayerBar({
  text,
  turns,
  speakers,
  cacheKey,
  targetLang = 'English',
  voice,
  style,
  playLabel = 'Putar Audio',
  className = '',
}: SmartAudioPlayerBarProps) {
  const audio = useSmartAudioState();
  const preferredVoice = usePreferredVoice();
  const resolvedVoice = voice || preferredVoice;
  const audioKey = buildSmartAudioKey({
    key: cacheKey,
    text,
    turns,
    speakers,
    voice: resolvedVoice,
  });

  const isMine = audio.activeKey === audioKey;
  const isLoading = isMine && audio.status === 'loading';
  const isPlaying = isMine && audio.status === 'playing';
  const isPaused = isMine && audio.status === 'paused';
  const currentTime = isMine ? audio.currentTime : 0;
  const duration = isMine ? audio.duration : 0;
  const isSlow = audio.rate < 0.95;

  const hasContent = Boolean(text?.trim() || (turns && turns.length > 0));

  const handleToggle = () => {
    if (!hasContent) return;
    const liveVoice = voice || getPreferredTtsVoice();
    void toggleSmartAudio({
      key: buildSmartAudioKey({
        key: cacheKey,
        text,
        turns,
        speakers,
        voice: liveVoice,
      }),
      text,
      turns,
      speakers,
      voice: liveVoice,
      style,
      targetLang,
    });
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-2.5 border border-duo-line bg-duo-card-sub px-3 py-2.5 ${className}`}
    >
      <button
        type="button"
        disabled={!hasContent}
        onClick={handleToggle}
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[2px] border px-3.5 text-xs font-semibold transition active:scale-[0.98] ${
          isPlaying
            ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
            : 'border-[#75b7c5] bg-[#75b7c5] text-[#0c1316] hover:bg-[#89c7d4] disabled:opacity-45'
        }`}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Menyiapkan...</span>
          </>
        ) : isPlaying ? (
          <>
            <Pause className="h-4 w-4" />
            <span>Jeda</span>
          </>
        ) : isPaused && duration > 0 && currentTime < duration - 0.12 ? (
          <>
            <Play className="h-4 w-4 fill-current" />
            <span>Lanjut</span>
          </>
        ) : (
          <>
            <Play className="h-4 w-4 fill-current" />
            <span>{playLabel}</span>
          </>
        )}
      </button>

      {/* Interactive Scrubber */}
      <div className="flex min-w-[120px] flex-1 items-center gap-2">
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={0.05}
          value={duration > 0 ? Math.min(currentTime, duration) : 0}
          disabled={!isMine || duration <= 0}
          onChange={(e) => seekSmartAudio(audioKey, Number(e.target.value))}
          aria-label="Geser posisi audio"
          className="h-1.5 flex-1 cursor-pointer accent-[#75b7c5] disabled:cursor-default disabled:opacity-40"
        />
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-duo-muted">
          {formatAudioTime(currentTime)}
          {duration > 0 ? ` / ${formatAudioTime(duration)}` : ''}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => setSmartAudioRate(isSlow ? 1 : 0.8)}
          className={`inline-flex h-8 items-center rounded-[2px] border px-2 font-mono text-[11px] font-semibold transition active:scale-[0.98] ${
            isSlow
              ? 'border-duo-yellow/60 bg-duo-yellow/12 text-duo-yellow'
              : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
          }`}
          title="Ubah kecepatan suara (0.8x pelan / 1x normal)"
        >
          {isSlow ? '0.8x' : '1x'}
        </button>

        {isMine && duration > 0 && (
          <button
            type="button"
            onClick={() => restartSmartAudio(audioKey)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-duo-line bg-duo-bg text-duo-muted transition hover:text-duo-text active:scale-[0.98]"
            title="Putar ulang dari awal"
            aria-label="Putar ulang dari awal"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
