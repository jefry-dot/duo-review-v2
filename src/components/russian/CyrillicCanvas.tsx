'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eraser, Volume2 } from 'lucide-react';
import {
  ALL_RUSSIAN_LETTERS,
  RUSSIAN_STEPS,
  type RussianLetter,
} from '@/lib/curriculum/russian-steps';
import { speakBrowser } from '@/lib/audio-fx';

const LETTER_STAGES = [
  { id: 'all', label: 'Semua (33)', letters: ALL_RUSSIAN_LETTERS },
  ...RUSSIAN_STEPS.filter((s) => s.letters.length > 0).map((s) => ({
    id: s.id,
    label: `${s.num} (${s.letters.length})`,
    letters: s.letters,
  })),
];

export function CyrillicCanvas() {
  const [stageId, setStageId] = useState('ru_step_1');
  const [letterIdx, setLetterIdx] = useState(0);
  const [cursiveMode, setCursiveMode] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const activeStage =
    LETTER_STAGES.find((s) => s.id === stageId) || LETTER_STAGES[0];
  const letters: RussianLetter[] = activeStage.letters;
  const activeLetter = letters[letterIdx] || letters[0];

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }, []);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const rect = stage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#58cc02';
    }
  }, []);

  useEffect(() => {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => window.removeEventListener('resize', resizeCanvas);
  }, [resizeCanvas]);

  const selectLetter = (idx: number) => {
    const wrapped = (idx + letters.length) % letters.length;
    setLetterIdx(wrapped);
    clearCanvas();
    const next = letters[wrapped];
    if (next) speakBrowser(next.say, 'Russian');
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const p = getPointerPos(e);
    lastPosRef.current = p;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#58cc02';
      ctx.fill();
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const p = getPointerPos(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = '#58cc02';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    lastPosRef.current = p;
  };

  const onPointerUp = () => {
    drawingRef.current = false;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-black text-duo-text">
            ✍️ Kanvas Latihan Menulis Rusia
          </h2>
          <p className="text-xs text-duo-muted">
            Pilih huruf lalu goreskan jari / mouse mengikuti bayangan di kanvas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCursiveMode((v) => !v);
            clearCanvas();
          }}
          className="rounded-xl border-2 border-duo-yellow/55 bg-duo-yellow/12 px-3 py-1.5 text-xs font-extrabold text-duo-yellow transition active:scale-95"
        >
          Mode: {cursiveMode ? 'Kursif (Sambung)' : 'Cetak'}
        </button>
      </div>

      {/* Stage Filter Chips */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {LETTER_STAGES.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => {
              setStageId(st.id);
              setLetterIdx(0);
              clearCanvas();
            }}
            className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition ${
              stageId === st.id
                ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Letter Picker Strip */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {letters.map((l, idx) => (
          <button
            key={`${l.char}-${idx}`}
            type="button"
            onClick={() => selectLetter(idx)}
            className={`flex h-10 min-w-[42px] shrink-0 items-center justify-center rounded-xl border-2 text-base font-black transition ${
              idx === letterIdx
                ? 'border-duo-blue bg-duo-blue text-white'
                : 'border-duo-line bg-duo-card-sub text-duo-text hover:border-duo-blue/60'
            }`}
          >
            {l.char.split(' ')[0]}
          </button>
        ))}
      </div>

      {/* Active Letter Info Card */}
      {activeLetter && (
        <div className="duo-card-sub flex items-center justify-between gap-3 p-3.5">
          <div>
            <div className="text-sm font-extrabold">
              Cetak:{' '}
              <span className="text-base text-duo-blue">
                {activeLetter.char}
              </span>{' '}
              &nbsp;|&nbsp; Kursif:{' '}
              <span className="letter-cursive text-lg text-duo-yellow">
                {activeLetter.char}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-duo-muted">
              Bunyi: <b className="text-duo-text">{activeLetter.sound}</b> •
              Contoh: {activeLetter.ex} ({activeLetter.tip})
            </div>
          </div>

          <button
            type="button"
            onClick={() => speakBrowser(activeLetter.say, 'Russian')}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-duo-blue text-white active:scale-95"
            title="Dengar bunyi huruf"
          >
            <Volume2 className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Drawing Canvas Stage */}
      <div
        ref={stageRef}
        className="relative h-[260px] w-full touch-none overflow-hidden rounded-2xl border-2 border-duo-line bg-[#101b20] select-none"
      >
        <div className="canvas-lines pointer-events-none absolute inset-0" />
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center leading-none select-none ${
            cursiveMode
              ? 'letter-cursive text-[128px] font-normal text-duo-yellow/20'
              : 'text-[128px] font-black text-duo-text/15'
          }`}
        >
          {activeLetter?.char}
        </div>
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
        />
      </div>

      {/* Controls */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => selectLetter(letterIdx - 1)}
          className="duo-btn duo-btn-ghost"
        >
          <ChevronLeft className="h-4 w-4" />
          Lalu
        </button>
        <button
          type="button"
          onClick={clearCanvas}
          className="duo-btn duo-btn-red"
        >
          <Eraser className="h-4 w-4" />
          Hapus
        </button>
        <button
          type="button"
          onClick={() => selectLetter(letterIdx + 1)}
          className="duo-btn duo-btn-blue"
        >
          Lanjut
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
