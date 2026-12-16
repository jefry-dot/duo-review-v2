'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '@/components/providers/AppContext';
import { ShadowingDrill } from '@/components/speaking/ShadowingDrill';
import { ToeflSpeakingDrill } from '@/components/speaking/ToeflSpeakingDrill';
import { LiveVoiceTutorClient } from '@/components/speaking/LiveVoiceTutorClient';

type SpeakingTab = 'shadowing' | 'toefl' | 'live';

function SpeakingStudioContent() {
  const searchParams = useSearchParams();
  const { advancedMode } = useAppContext();

  const tabParam = searchParams.get('tab');
  const logIdParam = searchParams.get('logId');
  const shouldOpenLive = tabParam === 'live' || Boolean(logIdParam);
  const routeKey = `${tabParam || ''}:${logIdParam || ''}`;

  const [manualChoice, setManualChoice] = useState<{
    key: string;
    tab: SpeakingTab;
  } | null>(null);

  const tab: SpeakingTab =
    manualChoice?.key === routeKey
      ? manualChoice.tab
      : shouldOpenLive
        ? 'live'
        : 'shadowing';

  const setTab = (next: SpeakingTab) => {
    setManualChoice({ key: routeKey, tab: next });
  };

  const activeTab: SpeakingTab = !advancedMode && tab === 'toefl' ? 'shadowing' : tab;

  const tabs = advancedMode
    ? [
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
      ]
    : [
        {
          key: 'shadowing' as const,
          emoji: '🗣️',
          title: 'Latih Ucap Kata',
          sub: 'Dengar lalu tirukan kosakatamu',
        },
        {
          key: 'live' as const,
          emoji: '📞',
          title: 'Ngobrol Santai',
          sub: 'Praktik suara 1–2 menit pakai katamu',
        },
      ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="duo-card-hero p-5">
        <h1 className="text-lg font-bold tracking-tight text-duo-text">
          {advancedMode
            ? 'Speaking Studio & Live Voice AI'
            : 'Latih Ucap & Ngobrol Santai'}
        </h1>
        <p className="mt-1 text-xs text-duo-muted">
          {advancedMode
            ? 'Dari belajar pelafalan IPA & Shadowing, simulasi TOEFL iBT Speaking 15s→45s, hingga teleponan 2 arah real-time dengan Gemini 3.8 Live.'
            : 'Latihan suara singkat 1–2 menit supaya kosakata yang kamu hafal nggak cuma diingat, tapi juga berani diucapin.'}
        </p>

        <div
          className={`mt-4 grid grid-cols-1 gap-2 ${
            advancedMode ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-[2px] border p-3 text-left transition active:scale-[0.99] ${
                activeTab === item.key
                  ? 'border-duo-blue bg-duo-blue/12 text-duo-text'
                  : 'border-duo-line bg-duo-card-sub text-duo-muted hover:border-duo-line-2 hover:text-duo-text'
              }`}
            >
              <div className="text-sm font-semibold">
                {item.title}
              </div>
              <div className="mt-0.5 text-[11px] opacity-80">{item.sub}</div>
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'shadowing' && <ShadowingDrill />}
      {activeTab === 'toefl' && advancedMode && <ToeflSpeakingDrill />}
      {activeTab === 'live' && (
        <LiveVoiceTutorClient
          key={logIdParam || 'default'}
          initialLogId={logIdParam}
        />
      )}
    </div>
  );
}

export default function SpeakingStudioPage() {
  return (
    <Suspense fallback={null}>
      <SpeakingStudioContent />
    </Suspense>
  );
}
