'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, Sparkles, Volume2 } from 'lucide-react';
import { ExamCountdownTimer } from './ExamCountdownTimer';
import { playSoundFx, speakBrowser } from '@/lib/audio-fx';
import { useToast } from '@/components/providers/ToastProvider';
import type { ToeflVocabSave } from './ReadingSplitView';
import { todayDateString, type SuggestedVocabCard } from '@/types/database';

interface WritingPromptItem {
  id: string;
  category: string;
  title: string;
  prompt: string;
  suggestedMinutes: number;
}

interface WritingEvaluation {
  bandScore: number;
  scaledScore: number;
  summary: string;
  rubric: {
    taskDevelopment: number;
    organization: number;
    grammarAccuracy: number;
    vocabularyRange: number;
  };
  strengths: string[];
  grammarFixes: Array<{
    original: string;
    corrected: string;
    reason: string;
    grammarTag?: string;
  }>;
  upgradedVocabulary: Array<{
    basic: string;
    academic: string;
    ipa?: string;
    meaning: string;
  }>;
  suggestedCards?: SuggestedVocabCard[];
  nativeBand5Rewrite: string;
}

interface WritingEditorProps {
  timedMode: boolean;
  onSaveVocab: (vocab: ToeflVocabSave, unit: string) => Promise<boolean>;
}

export function WritingEditor({ timedMode, onSaveVocab }: WritingEditorProps) {
  const { toast } = useToast();
  const [prompts, setPrompts] = useState<WritingPromptItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [essay, setEssay] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<WritingEvaluation | null>(null);
  const [savedUpgrades, setSavedUpgrades] = useState<Set<string>>(new Set());
  const elapsedRef = useRef(0);

  useEffect(() => {
    fetch('/api/ai/toefl-writing')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.prompts) setPrompts(d.prompts);
      })
      .catch(() => undefined);
  }, []);

  const activePrompt = prompts[selectedIdx] || null;
  const wordCount = essay.trim() ? essay.trim().split(/\s+/).length : 0;

  const handleEvaluate = async () => {
    if (!activePrompt) return;
    if (wordCount < 30) {
      toast('Tulis minimal 30 kata (target ideal 150–250 kata).');
      return;
    }

    setEvaluating(true);
    try {
      const res = await fetch('/api/ai/toefl-writing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptText: activePrompt.prompt,
          topicTitle: activePrompt.title,
          essay,
          timeSpentSeconds: elapsedRef.current,
          date: todayDateString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal mengevaluasi esai.');
        return;
      }
      setEvaluation(data.evaluation as WritingEvaluation);
      setSavedUpgrades(new Set());
      playSoundFx('complete');
      toast('Esai dinilai & skor tersimpan ke Statistik! 🎉');
    } catch {
      toast('Gagal menghubungi evaluator AI.');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-duo-text">
              ✍️ TOEFL Writing Lab (150–250 Kata)
            </h2>
            <p className="text-xs text-duo-muted">
              Penilaian rubrik TOEFL Band 0–5 + Koreksi Grammar + Native Band-5 Rewrite
            </p>
          </div>
          {timedMode && activePrompt && !evaluation && (
            <ExamCountdownTimer
              key={activePrompt.id}
              totalSeconds={activePrompt.suggestedMinutes * 60}
              running={true}
              onTickElapsed={(sec) => {
                elapsedRef.current = sec;
              }}
              onExpire={() =>
                toast('⏰ Waktu 15 menit habis! Klik Nilai Esai Sekarang.')
              }
            />
          )}
        </div>

        {/* Prompt Picker */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {prompts.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedIdx(idx);
                setEvaluation(null);
                setSavedUpgrades(new Set());
                elapsedRef.current = 0;
              }}
              className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition ${
                selectedIdx === idx
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                  : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
              }`}
            >
              #{idx + 1} {p.title}
            </button>
          ))}
        </div>

        {activePrompt && (
          <div className="mt-4 rounded-2xl border-2 border-duo-blue/35 border-l-4 border-l-duo-blue bg-duo-blue/[0.08] p-4">
            <div className="text-[11px] font-black text-duo-blue uppercase">
              {activePrompt.category} · Target {activePrompt.suggestedMinutes} Menit
            </div>
            <p className="mt-1.5 text-[15.5px] font-bold leading-relaxed text-duo-text">
              {activePrompt.prompt}
            </p>
          </div>
        )}

        <div className="mt-4">
          <textarea
            rows={9}
            value={essay}
            onChange={(e) => setEssay(e.target.value)}
            placeholder="Write your TOEFL response here... Aim for a clear thesis statement, 2 supporting arguments with concrete examples, and a brief conclusion (150–250 words)."
            className="duo-input min-h-[210px] text-[15.5px] leading-relaxed"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span
              className={
                wordCount >= 150 && wordCount <= 280
                  ? 'text-duo-green'
                  : wordCount >= 30
                    ? 'text-duo-yellow'
                    : 'text-duo-muted'
              }
            >
              Jumlah kata: {wordCount} kata (Target ideal: 150–250 kata)
            </span>
            <button
              type="button"
              onClick={() => {
                setEssay('');
                setEvaluation(null);
              }}
              className="text-duo-muted hover:text-duo-red"
            >
              Bersihkan teks
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={evaluating || wordCount < 30}
          onClick={handleEvaluate}
          className="duo-btn duo-btn-primary mt-4 w-full"
        >
          <Sparkles className="h-4 w-4" />
          {evaluating
            ? 'AI Rater sedang menilai rubrik & menyusun Band-5 Rewrite...'
            : 'Nilai Esai dengan Rubrik TOEFL'}
        </button>
      </div>

      {/* EVALUATION RESULT */}
      {evaluation && (
        <div className="space-y-4 animate-fade-in">
          <div className="duo-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold text-duo-blue uppercase">
                  Hasil Penilaian TOEFL Writing
                </div>
                <h3 className="mt-1 text-2xl font-black text-duo-green">
                  Band {evaluation.bandScore.toFixed(1)} / 5.0{' '}
                  <span className="text-base text-duo-yellow">
                    (Skor {evaluation.scaledScore} / 30)
                  </span>
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
                {[
                  { label: 'Task', val: evaluation.rubric?.taskDevelopment ?? 0 },
                  { label: 'Struktur', val: evaluation.rubric?.organization ?? 0 },
                  { label: 'Grammar', val: evaluation.rubric?.grammarAccuracy ?? 0 },
                  { label: 'Vocab', val: evaluation.rubric?.vocabularyRange ?? 0 },
                ].map((r) => (
                  <div
                    key={r.label}
                    className="rounded-xl border border-duo-line bg-duo-bg px-3 py-2"
                  >
                    <div className="text-base font-black text-duo-text">
                      {r.val}/5
                    </div>
                    <div className="text-[10px] text-duo-muted">{r.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <p className="mt-4 text-base leading-relaxed text-duo-text">
              {evaluation.summary}
            </p>

            {/* Grammar Fixes */}
            {evaluation.grammarFixes?.length > 0 && (
              <div className="mt-5 space-y-2">
                <h4 className="text-sm font-black text-duo-yellow">
                  🔧 Koreksi Grammar &amp; Kalimat
                </h4>
                {evaluation.grammarFixes.map((fix, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-duo-line bg-duo-bg p-3.5 text-sm leading-relaxed"
                  >
                    {fix.grammarTag && (
                      <span className="mb-1 inline-block rounded bg-duo-yellow/15 px-2 py-0.5 text-[10px] font-extrabold text-duo-yellow">
                        {fix.grammarTag}
                      </span>
                    )}
                    <div className="text-duo-red line-through">
                      {fix.original}
                    </div>
                    <div className="mt-0.5 font-bold text-duo-green">
                      → {fix.corrected}
                    </div>
                    <div className="mt-1 text-xs text-duo-muted">
                      💡 {fix.reason}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Upgraded Academic Vocabulary */}
            {evaluation.upgradedVocabulary?.length > 0 && (
              <div className="mt-5 space-y-2">
                <h4 className="text-sm font-black text-duo-blue">
                  ⬆️ Upgrade Kosakata Akademik
                </h4>
                {evaluation.upgradedVocabulary.map((u, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-duo-line bg-duo-bg p-3 text-sm"
                  >
                    <div>
                      <span className="text-duo-muted">{u.basic}</span> →{' '}
                      <b className="text-duo-green">{u.academic}</b>{' '}
                      {u.ipa && (
                        <span className="font-mono text-xs text-duo-blue">
                          {u.ipa}
                        </span>
                      )}{' '}
                      <span className="text-xs text-duo-muted">
                        ({u.meaning})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={savedUpgrades.has(u.academic)}
                      onClick={async () => {
                        const ok = await onSaveVocab(
                          {
                            word: u.academic,
                            ipa: u.ipa || '',
                            meaning: u.meaning,
                            notes: `TOEFL Academic upgrade for "${u.basic}"`,
                            sourceModule: 'writing',
                            grammarTag: 'Academic Vocab',
                          },
                          'TOEFL Writing Upgrades'
                        );
                        if (ok) {
                          setSavedUpgrades((p) => new Set(p).add(u.academic));
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                    >
                      {savedUpgrades.has(u.academic) ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Tersimpan
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" /> Simpan
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Suggested Mistake-to-SM2 Cards */}
            {evaluation.suggestedCards && evaluation.suggestedCards.length > 0 && (
              <div className="mt-5 space-y-2">
                <h4 className="text-sm font-black text-duo-green">
                  📌 Kartu SM-2 Rekomendasi (Dari Kesalahan Esaimu)
                </h4>
                {evaluation.suggestedCards.map((card, i) => {
                  const key = `sug_${card.word}_${i}`;
                  return (
                    <div
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-duo-green/35 bg-duo-bg p-3 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <b className="text-duo-text">{card.word}</b>{' '}
                        {card.ipa && (
                          <span className="font-mono text-xs text-duo-blue">
                            {card.ipa}
                          </span>
                        )}{' '}
                        <span className="text-xs text-duo-muted">
                          = {card.meaning}
                        </span>
                        {card.example && (
                          <div className="mt-0.5 text-xs italic text-duo-muted">
                            “{card.example}”
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={savedUpgrades.has(key)}
                        onClick={async () => {
                          const ok = await onSaveVocab(
                            {
                              word: card.word,
                              ipa: card.ipa || '',
                              meaning: card.meaning,
                              example: card.example || '',
                              exampleTranslation: card.exampleTranslation || '',
                              notes: card.notes || 'TOEFL Writing Mistake-to-SM2',
                              sourceModule: 'writing',
                              grammarTag: card.grammarTag || 'Writing Grammar',
                            },
                            'TOEFL Writing Mistake Bank'
                          );
                          if (ok) {
                            setSavedUpgrades((p) => new Set(p).add(key));
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                      >
                        {savedUpgrades.has(key) ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Tersimpan
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3.5 w-3.5" /> Simpan ke SM-2
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Native Band-5 Rewrite */}
            {evaluation.nativeBand5Rewrite && (
              <div className="mt-5 rounded-2xl border-2 border-duo-green/45 bg-duo-green/[0.08] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-black text-duo-green">
                    🌟 Native Band-5 Rewrite (Contoh Versi Skor Sempurna)
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      speakBrowser(evaluation.nativeBand5Rewrite, 'English', 0.92)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-duo-blue px-2.5 py-1 text-xs font-extrabold text-white"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Dengarkan
                  </button>
                </div>
                <p className="whitespace-pre-line text-[15.5px] leading-relaxed text-duo-text">
                  {evaluation.nativeBand5Rewrite}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
