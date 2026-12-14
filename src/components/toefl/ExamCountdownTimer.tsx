'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';

interface ExamCountdownTimerProps {
  totalSeconds: number;
  running: boolean;
  onTickElapsed?: (elapsed: number) => void;
  onExpire?: () => void;
}

export function ExamCountdownTimer({
  totalSeconds,
  running,
  onTickElapsed,
  onExpire,
}: ExamCountdownTimerProps) {
  const [remaining, setRemaining] = useState(totalSeconds);
  const remainingRef = useRef(totalSeconds);
  const expiredRef = useRef(false);
  const onTickRef = useRef(onTickElapsed);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onTickRef.current = onTickElapsed;
  }, [onTickElapsed]);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const prev = remainingRef.current;
      const next = Math.max(0, prev - 1);
      remainingRef.current = next;
      setRemaining(next);

      const elapsed = totalSeconds - next;
      onTickRef.current?.(elapsed);
      if (next === 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpireRef.current?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, totalSeconds]);

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const lowWarning = remaining <= Math.max(30, totalSeconds * 0.2);
  const critical = remaining <= 30;

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-black tabular-nums transition ${
        critical
          ? 'animate-pulse border-duo-red bg-duo-red/20 text-duo-red'
          : lowWarning
            ? 'border-duo-yellow bg-duo-yellow/15 text-duo-yellow'
            : 'border-duo-blue/45 bg-duo-blue/12 text-duo-blue'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      <span>
        {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </span>
    </div>
  );
}
