'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square } from 'lucide-react';

interface AudioRecorderProps {
  maxSeconds?: number;
  autoStartSignal?: number;
  disabled?: boolean;
  onRecorded: (blob: Blob, durationSeconds: number) => void;
  onRecordingChange?: (recording: boolean) => void;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export function AudioRecorder({
  maxSeconds = 45,
  autoStartSignal = 0,
  disabled = false,
  onRecorded,
  onRecordingChange,
}: AudioRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const lastSignalRef = useRef(autoStartSignal);
  const previewUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const onRecordedRef = useRef(onRecorded);
  const onRecordingChangeRef = useRef(onRecordingChange);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
  }, [onRecorded]);

  useEffect(() => {
    onRecordingChangeRef.current = onRecordingChange;
  }, [onRecordingChange]);

  const setRecordingState = useCallback((next: boolean) => {
    setRecording(next);
    onRecordingChangeRef.current?.(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopTracks = useCallback(() => {
    clearTimer();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, [clearTimer]);

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const stopRecording = useCallback(() => {
    clearTimer();
    setRecordingState(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      // Let recorder.onstop call stopTracks() after flushing the final audio chunk
      recorderRef.current.stop();
    } else {
      stopTracks();
    }
  }, [clearTimer, setRecordingState, stopTracks]);

  const startRecording = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      return;
    }
    setErrorMsg('');
    clearPreview();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorMsg(
        'Browser ini tidak mendukung akses mikrofon (pastikan dibuka lewat HTTPS atau localhost).'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      elapsedRef.current = 0;
      setElapsed(0);

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        stopTracks();
        recorderRef.current = null;
        if (!mountedRef.current) return;

        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        if (blob.size > 0) {
          onRecordedRef.current(blob, Math.max(1, elapsedRef.current));
        }
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setRecordingState(true);

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsed(elapsedRef.current);
        if (elapsedRef.current >= maxSeconds) {
          stopRecording();
        }
      }, 1000);
    } catch {
      stopTracks();
      setRecordingState(false);
      setErrorMsg(
        'Izin mikrofon ditolak atau tidak ditemukan. Aktifkan izin mikrofon di ikon gembok browser lalu coba lagi.'
      );
    }
  }, [clearPreview, maxSeconds, setRecordingState, stopRecording, stopTracks]);

  useEffect(() => {
    if (autoStartSignal > 0 && autoStartSignal !== lastSignalRef.current) {
      lastSignalRef.current = autoStartSignal;
      void startRecording();
    }
  }, [autoStartSignal, startRecording]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      stopTracks();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [stopTracks]);

  const remaining = Math.max(0, maxSeconds - elapsed);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {!recording ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void startRecording()}
            className="duo-btn duo-btn-red flex-1 sm:flex-none sm:min-w-[200px]"
          >
            <Mic className="h-4 w-4" />
            {previewUrl ? 'Rekam Ulang' : 'Mulai Rekam Suara'}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="duo-btn duo-btn-red flex-1 animate-pulse sm:flex-none sm:min-w-[220px]"
          >
            <Square className="h-4 w-4 fill-current" />
            Stop Rekam ({elapsed}s / {maxSeconds}s)
          </button>
        )}

        {recording && (
          <span className="inline-flex items-center gap-2 rounded-full border border-duo-red/50 bg-duo-red/15 px-3 py-1.5 text-xs font-extrabold text-duo-red">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-duo-red" />
            Merekam... sisa {remaining} dtk
          </span>
        )}

        {previewUrl && !recording && (
          <button
            type="button"
            onClick={clearPreview}
            className="inline-flex items-center gap-1 rounded-xl border border-duo-line px-3 py-2 text-xs font-bold text-duo-muted hover:text-duo-text"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        )}
      </div>

      {previewUrl && !recording && (
        <audio src={previewUrl} controls className="w-full" />
      )}

      {errorMsg && (
        <div className="rounded-xl border border-duo-red/50 bg-duo-red/12 p-3 text-xs font-bold text-duo-red">
          ⚠️ {errorMsg}
        </div>
      )}
    </div>
  );
}
