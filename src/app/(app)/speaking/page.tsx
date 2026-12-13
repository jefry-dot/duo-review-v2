'use client';

import React, { useState } from 'react';
import { ShadowingDrill } from '@/components/speaking/ShadowingDrill';
import { ToeflSpeakingDrill } from '@/components/speaking/ToeflSpeakingDrill';
import { LiveVoiceTutorClient } from '@/components/speaking/LiveVoiceTutorClient';

type SpeakingTab = 'shadowing' | 'toefl' | 'live';

export default function SpeakingStudioPage() {
  const [tab, setTab] = useState<SpeakingTab>('shadowing');

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="duo-card p-5">
        <h1 className="text-xl font-black text-duo-text">
          🎙️ Speaking Studio &amp; Live Voice AI
        </h1>
        <p className="mt-1 text-xs text-duo-muted">
          Dari belajar pelafalan IPA &amp; Shadowing, simulasi TOEFL iBT Speaking 15s→45s, hingga teleponan 2 arah real-time dengan Gemini 3.8 Live!
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            {
              key: 'shadowing' as const,
              emoji: '🗣️',
              title: 'Shadowing Lab',
              sub: 'IPA Stress & Pelafalan',
            },
            {
              key: 'toefl' as const,
              emoji: '⏱️',
              title: 'TOEFL Speaking',
              sub: '15s Mikir → 45s Ngomong',
            },
            {
              key: 'live' as const,
              emoji: '📞',
              title: 'Live Voice Tutor',
              sub: 'Teleponan Real-Time AI',
            },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-2xl border-2 p-3 text-left transition ${
                tab === item.key
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-text'
                  : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-blue/50 hover:text-duo-text'
              }`}
            >
              <div className="text-sm font-black">
                {item.emoji} {item.title}
              </div>
              <div className="mt-0.5 text-[11px] opacity-80">{item.sub}</div>
            </button>
          ))}
        </div>
      </div>

      {tab === 'shadowing' && <ShadowingDrill />}
      {tab === 'toefl' && <ToeflSpeakingDrill />}
      {tab === 'live' && <LiveVoiceTutorClient />}
    </div>
  );
}
