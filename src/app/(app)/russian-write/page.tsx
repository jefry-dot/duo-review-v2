'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { CyrillicCanvas } from '@/components/russian/CyrillicCanvas';
import { AlphabetQuiz } from '@/components/russian/AlphabetQuiz';

export default function RussianWritePage() {
  const router = useRouter();
  const { profile, updateProfileState } = useAppContext();
  const { toast } = useToast();
  const [tab, setTab] = useState<'canvas' | 'quiz'>('canvas');
  const [switching, setSwitching] = useState(false);

  const isRussian = profile.target_lang === 'Russian';

  const switchToRussian = async () => {
    setSwitching(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_lang: 'Russian' }),
      });
      if (res.ok) {
        const data = await res.json();
        updateProfileState(data.profile);
        toast('Bahasa aktif dialihkan ke Russian 🇷🇺');
        router.refresh();
      }
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {!isRussian && (
        <div className="duo-card flex flex-wrap items-center justify-between gap-3 border-duo-yellow/50 bg-duo-yellow/10 p-4">
          <div className="text-sm">
            <b className="text-duo-yellow">
              🇷🇺 Modul Khusus Bahasa Rusia
            </b>
            <p className="text-xs text-duo-muted">
              Bahasa aktifmu saat ini adalah <b>{profile.target_lang}</b>. Alihkan
              ke Russian jika ingin melatih kosakata &amp; review Rusia terpisah.
            </p>
          </div>
          <button
            type="button"
            disabled={switching}
            onClick={switchToRussian}
            className="duo-btn duo-btn-yellow text-xs"
          >
            {switching ? 'Mengalihkan...' : 'Ganti Bahasa ke Russian'}
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex gap-2 rounded-2xl border border-duo-line bg-duo-card-sub p-1.5">
        <button
          type="button"
          onClick={() => setTab('canvas')}
          className={`flex-1 rounded-xl py-2.5 text-sm font-extrabold transition ${
            tab === 'canvas'
              ? 'bg-duo-blue text-white shadow'
              : 'text-duo-muted hover:text-duo-text'
          }`}
        >
          ✍️ Kanvas Cetak &amp; Kursif
        </button>
        <button
          type="button"
          onClick={() => setTab('quiz')}
          className={`flex-1 rounded-xl py-2.5 text-sm font-extrabold transition ${
            tab === 'quiz'
              ? 'bg-duo-blue text-white shadow'
              : 'text-duo-muted hover:text-duo-text'
          }`}
        >
          🎯 Kuis 33 Huruf
        </button>
      </div>

      <div className="duo-card p-5 sm:p-6">
        {tab === 'canvas' ? <CyrillicCanvas /> : <AlphabetQuiz />}
      </div>
    </div>
  );
}
