'use client';

import React, { useState } from 'react';
import { Brain, Sparkles } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { todayDateString } from '@/types/database';

export interface AdvisorRecommendation {
  title: string;
  badge: string;
  reason: string;
  topicPrompt: string;
}

interface AdvisorResult {
  diagnosis?: string;
  focusTip?: string;
  recommendations?: AdvisorRecommendation[];
}

interface AiAdvisorDrawerProps {
  onStartTopic: (title: string, topicPrompt: string) => void;
}

export function AiAdvisorDrawer({ onStartTopic }: AiAdvisorDrawerProps) {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [customTopic, setCustomTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [advisor, setAdvisor] = useState<AdvisorResult | null>(null);

  const askAdvisor = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'advisor',
          customGoal: customTopic.trim(),
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Advisor AI sedang sibuk');
        return;
      }
      setAdvisor(data as AdvisorResult);
    } catch {
      toast('Gagal meminta rekomendasi AI.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="duo-card p-5 sm:p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-base font-black text-duo-text">
            <Brain className="h-4 w-4 text-duo-blue" />
            Topik Bebas &amp; Personal AI Advisor
          </h2>
          <p className="text-xs text-duo-muted">
            Tulis topik Bahasa Inggris apa pun atau minta Advisor AI menganalisis kelemahanmu dari database ({profile.cefr_level} · TOEFL {profile.toefl_track}).
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={customTopic}
          onChange={(e) => setCustomTopic(e.target.value)}
          placeholder="Contoh: Bedanya Although vs Despite, Email Follow-Up, atau Interview STAR..."
          className="duo-input flex-1"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && customTopic.trim()) {
              onStartTopic(customTopic.trim(), customTopic.trim());
            }
          }}
        />
        <button
          type="button"
          disabled={!customTopic.trim()}
          onClick={() => onStartTopic(customTopic.trim(), customTopic.trim())}
          className="duo-btn duo-btn-primary text-xs sm:shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          Buat Kelas
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => void askAdvisor()}
          className="duo-btn duo-btn-blue text-xs sm:shrink-0"
        >
          {loading ? 'Menganalisis...' : '🧭 Tanya Advisor AI'}
        </button>
      </div>

      {advisor && (
        <div className="duo-card-sub mt-3 space-y-3 p-4 animate-fade-in">
          {advisor.diagnosis && (
            <p className="text-sm leading-relaxed text-duo-text">
              🩺 <b>Diagnosis:</b> {advisor.diagnosis}
            </p>
          )}
          {advisor.focusTip && (
            <p className="rounded-xl border border-duo-yellow/35 bg-duo-yellow/10 px-3 py-2 text-xs font-bold text-duo-yellow">
              💡 Fokus Sekarang: {advisor.focusTip}
            </p>
          )}
          {advisor.recommendations && advisor.recommendations.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {advisor.recommendations.map((rec, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onStartTopic(rec.title, rec.topicPrompt || rec.title)}
                  className="flex flex-col justify-between rounded-xl border-2 border-duo-line bg-duo-bg p-3 text-left transition hover:border-duo-blue"
                >
                  <div>
                    <span className="inline-block rounded-md bg-duo-blue/15 px-2 py-0.5 text-[10px] font-black text-duo-blue">
                      {rec.badge || 'Rekomendasi'}
                    </span>
                    <div className="mt-1.5 text-sm font-black text-duo-text">
                      {rec.title}
                    </div>
                    <p className="mt-1 text-xs leading-snug text-duo-muted">
                      {rec.reason}
                    </p>
                  </div>
                  <div className="mt-2.5 text-xs font-extrabold text-duo-green">
                    Mulai Materi Ini →
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
