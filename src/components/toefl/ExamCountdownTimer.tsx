'use client';

import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        const next = Math.max(0, prev - 1);
        const elapsed = totalSeconds - next;
        if (onTickElapsed) onTickElapsed(elapsed);
        if (next === 0 && prev > 0 && onExpire) {
          onExpire();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, totalSeconds, onTickElapsed, onExpire]);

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
