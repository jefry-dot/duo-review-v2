'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, Sparkles, Timer, Volume2 } from 'lucide-react';
import { AudioRecorder } from './AudioRecorder';
import { useToast } from '@/components/providers/ToastProvider';
import { todayDateString, type SuggestedVocabCard } from '@/types/database';
import {
  getCachedTtsAudio,
  playSoundFx,
  setCachedTtsAudio,
  speakBrowser,
} from '@/lib/audio-fx';

interface SpeakingTask {
  id: string;
  tag: string;
  prompt: string;
}

const TOEFL_SPEAKING_TASKS: SpeakingTask[] = [
  {
    id: 'sp_1',
    tag: 'Independent Choice',
    prompt:
      'Some students prefer studying alone in a quiet room, while others prefer studying in a group with classmates. Which do you prefer, and why? Include specific details and examples.',
  },
  {
    id: 'sp_2',
    tag: 'Agree / Disagree',
    prompt:
      'Do you agree or disagree with the following statement? Universities should require all students to take at least one public speaking course before graduation. Explain your opinion.',
  },
  {
    id: 'sp_3',
    tag: 'Technology & Work',
    prompt:
      'Many companies allow employees to work remotely from home instead of commuting to an office. Do you think remote work is mostly beneficial or harmful? Support your answer.',
  },
  {
    id: 'sp_4',
    tag: 'Daily Fluency',
    prompt:
      'Describe a skill you recently learned or want to master this year. Explain why this skill is important to you and how you practice it.',
  },
];

interface FullSpeakingEval {
  transcript: string;
  overallScore: number;
  toeflSpeakingScore: number;
  pronunciationScore: number;
  fluencyScore: number;
  grammarScore: number;
  fillerWords: string[];
  pronunciationIssues: Array<{
    word: string;
    heardAs: string;
    correctIpa: string;
    tip: string;
  }>;
  grammarCorrections: Array<{
    spoken: string;
    natural: string;
    reason: string;
    grammarTag?: string;
  }>;
  suggestedCards?: SuggestedVocabCard[];
  nativeVersion: string;
  coachSummary: string;
}

export function ToeflSpeakingDrill() {
  const { toast } = useToast();
  const [taskIdx, setTaskIdx] = useState(0);
  const [prepCountdown, setPrepCountdown] = useState<number | null>(null);
  const [autoRecordSignal, setAutoRecordSignal] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [evaluation, setEvaluation] = useState<FullSpeakingEval | null>(null);
  const [playingNative, setPlayingNative] = useState(false);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (nativeAudioRef.current) {
        nativeAudioRef.current.pause();
        nativeAudioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const activeTask = TOEFL_SPEAKING_TASKS[taskIdx] || TOEFL_SPEAKING_TASKS[0];

  // 15s Preparation Countdown -> Automatically triggers 45s Speaking Recorder!
  useEffect(() => {
    if (prepCountdown === null || prepCountdown <= 0) return;
    const id = window.setTimeout(() => {
      if (prepCountdown <= 1) {
        setPrepCountdown(null);
        playSoundFx('correct');
        toast('🎙️ BEEP! Waktu berpikir selesai — mulai ngomong 45 detik sekarang!');
        setAutoRecordSignal((s) => s + 1);
      } else {
        setPrepCountdown(prepCountdown - 1);
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [prepCountdown, toast]);

  const handleEvaluate = async () => {
    if (!recordedBlob) return;
    setEvaluating(true);
    try {
      const fd = new FormData();
      const ext = recordedBlob.type.includes('mp4') ? 'm4a' : 'webm';
      fd.append('audio', recordedBlob, `toefl-speaking.${ext}`);
      fd.append('mode', 'toefl_speaking');
      fd.append('promptText', activeTask.prompt);
      fd.append('topicTag', activeTask.tag);
      fd.append('evalLang', 'English');
      fd.append('durationSeconds', String(recordedDuration));
      fd.append('date', todayDateString());

      const res = await fetch('/api/ai/speaking-eval', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal mengevaluasi speaking.');
        return;
      }
      setEvaluation(data.evaluation as FullSpeakingEval);
      setSavedKeys(new Set());
      playSoundFx('complete');
      toast('Analisis pronunciation & grammar selesai! 🎉');
    } catch {
      toast('Gagal menghubungi server evaluator.');
    } finally {
      setEvaluating(false);
    }
  };

  const playNativeVersion = async () => {
    if (!evaluation?.nativeVersion || playingNative) return;
    setPlayingNative(true);
    const cacheKey = `native_speak_${evaluation.nativeVersion.slice(0, 60)}`;
    try {
      let dataUrl = await getCachedTtsAudio(cacheKey);
      if (!dataUrl) {
        const res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'single',
            text: evaluation.nativeVersion,
            voice: 'Puck',
            style: 'confident, natural TOEFL band-5 American English speaker',
          }),
        });
        if (res.ok) {
          const d = (await res.json()) as { audioDataUrl: string };
          dataUrl = d.audioDataUrl;
          await setCachedTtsAudio(cacheKey, dataUrl);
        }
      }
      if (dataUrl) {
        const audio = new Audio(dataUrl);
        nativeAudioRef.current = audio;
        audio.onended = () => {
          nativeAudioRef.current = null;
          setPlayingNative(false);
        };
        audio.onerror = () => {
          nativeAudioRef.current = null;
          setPlayingNative(false);
        };
        await audio.play();
        return;
      }
    } catch {
      // Fallback
    }
    speakBrowser(evaluation.nativeVersion, 'English', 0.94);
    setPlayingNative(false);
  };

  const saveMistakeCard = async (
    key: string,
    item: {
      word: string;
      meaning: string;
      ipa_phonetics?: string;
      example?: string;
      exampleTranslation?: string;
      notes?: string;
      grammar_tag?: string;
    }
  ) => {
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          targetLang: 'English',
          unit: 'Speaking Mistake Bank',
          source_module: 'speaking',
          grammar_tag: item.grammar_tag || 'Speaking',
          useAI: !item.meaning,
          date: todayDateString(),
          items: [item],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSavedKeys((prev) => new Set(prev).add(key));
        toast(
          (data.added ?? 0) > 0
            ? `"${item.word}" masuk ke antrean SM-2 Review! ✅`
            : `"${item.word}" sudah ada di SM-2 Review.`
        );
      } else {
        toast(data.error || 'Gagal menyimpan kartu.');
      }
    } catch {
      toast('Gagal menghubungi server.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-duo-text">
              ⏱️ Spontaneous Speaking / TOEFL iBT (15s → 45s)
            </h2>
            <p className="text-xs text-duo-muted">
              15 detik susun ide → 45 detik ngomong spontan → Gemini 3.5 Transcribe + Gemini 3.8 Flash evaluasi audio aslimu!
            </p>
          </div>
          <button
            type="button"
            disabled={prepCountdown !== null || evaluating || isRecording}
            onClick={() => {
              setRecordedBlob(null);
              setEvaluation(null);
              setPrepCountdown(15);
            }}
            className="duo-btn duo-btn-yellow text-xs"
          >
            <Timer className="h-4 w-4" />
            {prepCountdown !== null
              ? `Siapkan Ide: ${prepCountdown}s...`
              : 'Mulai Simulasi 15s → 45s'}
          </button>
        </div>

        {/* Task Picker */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {TOEFL_SPEAKING_TASKS.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTaskIdx(idx);
                setPrepCountdown(null);
                setRecordedBlob(null);
                setEvaluation(null);
              }}
              className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition ${
                taskIdx === idx
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                  : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
              }`}
            >
              Task #{idx + 1}: {t.tag}
            </button>
          ))}
        </div>

        {/* Prompt Card */}
        <div className="mt-4 rounded-2xl border-2 border-duo-blue/35 border-l-4 border-l-duo-blue bg-duo-blue/[0.08] p-4">
          <div className="text-[11px] font-black text-duo-blue uppercase">
            TOEFL Speaking Prompt · {activeTask.tag}
          </div>
          <p className="mt-1.5 text-base font-bold leading-relaxed text-duo-text">
            {activeTask.prompt}
          </p>
        </div>

        {/* 15s Prep Countdown Visual */}
        {prepCountdown !== null && (
          <div className="mt-4 rounded-2xl border-2 border-duo-yellow bg-duo-yellow/15 p-4 text-center animate-fade-in">
            <div className="text-xs font-black text-duo-yellow uppercase">
              🧠 WAKTU PERSIAPAN (SUSUN 2 ALASAN SINGKAT!)
            </div>
            <div className="my-1 text-4xl font-black text-duo-yellow tabular-nums">
              {prepCountdown} detik
            </div>
            <button
              type="button"
              onClick={() => {
                setPrepCountdown(null);
                playSoundFx('correct');
                toast('🎙️ Mulai ngomong 45 detik sekarang!');
                setAutoRecordSignal((s) => s + 1);
              }}
              className="mt-1 text-xs font-extrabold text-duo-text underline"
            >
              Lewati &amp; Langsung Rekam Sekarang →
            </button>
          </div>
        )}

        {/* Recorder */}
        <div className="mt-4 space-y-3 border-t border-duo-line pt-4">
          <AudioRecorder
            key={activeTask.id}
            maxSeconds={45}
            autoStartSignal={autoRecordSignal}
            disabled={evaluating || prepCountdown !== null}
            onRecordingChange={setIsRecording}
            onRecorded={(blob, dur) => {
              setRecordedBlob(blob);
              setRecordedDuration(dur);
              setEvaluation(null);
            }}
          />

          {recordedBlob && (
            <button
              type="button"
              disabled={evaluating}
              onClick={handleEvaluate}
              className="duo-btn duo-btn-primary w-full"
            >
              <Sparkles className="h-4 w-4" />
              {evaluating
                ? 'Mentranskrip Verbatim & Menganalisis Audio Asli...'
                : 'Evaluasi Pronunciation, Filler Words & Grammar ✨'}
            </button>
          )}
        </div>
      </div>

      {/* EVALUATION REPORT */}
      {evaluation && (
        <div className="duo-card space-y-5 p-5 sm:p-6 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-duo-blue uppercase">
                Laporan AI Speaking Evaluator
              </div>
              <h3 className="mt-1 text-2xl font-black text-duo-green">
                TOEFL Speaking: {evaluation.toeflSpeakingScore} / 30{' '}
                <span className="text-base text-duo-yellow">
                  ({evaluation.overallScore}%)
                </span>
              </h3>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-duo-line bg-duo-bg px-3 py-2">
                <div className="text-base font-black text-duo-blue">
                  {evaluation.pronunciationScore}%
                </div>
                <div className="text-[10px] text-duo-muted">Pronunciation</div>
              </div>
              <div className="rounded-xl border border-duo-line bg-duo-bg px-3 py-2">
                <div className="text-base font-black text-duo-yellow">
                  {evaluation.fluencyScore}%
                </div>
                <div className="text-[10px] text-duo-muted">Fluency</div>
              </div>
              <div className="rounded-xl border border-duo-line bg-duo-bg px-3 py-2">
                <div className="text-base font-black text-duo-green">
                  {evaluation.grammarScore}%
                </div>
                <div className="text-[10px] text-duo-muted">Grammar</div>
              </div>
            </div>
          </div>

          <p className="text-base leading-relaxed text-duo-text">
            {evaluation.coachSummary}
          </p>

          {/* Verbatim Transcript & Filler Words */}
          <div className="rounded-2xl border border-duo-line bg-duo-bg p-4">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-duo-muted uppercase">
                📝 Transkrip Verbatim (Gemini 3.5 Transcribe)
              </span>
              {evaluation.fillerWords?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {evaluation.fillerWords.map((fw, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-duo-yellow/18 px-2 py-0.5 text-[11px] font-extrabold text-duo-yellow"
                    >
                      Filler: {fw}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <p className="text-sm leading-relaxed text-duo-text">
              “{evaluation.transcript}”
            </p>
          </div>

          {/* Pronunciation Issues */}
          {evaluation.pronunciationIssues?.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-black text-duo-yellow">
                👄 Koreksi Pengucapan (Audio Asli)
              </h4>
              {evaluation.pronunciationIssues.map((p, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-duo-line bg-duo-bg p-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-duo-text">{p.word}</b>
                      <span className="font-mono text-xs text-duo-blue">
                        {p.correctIpa}
                      </span>
                      {p.heardAs && (
                        <span className="text-xs text-duo-red">
                          (terdengar: “{p.heardAs}”)
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-duo-muted">💡 {p.tip}</div>
                  </div>
                  <button
                    type="button"
                    disabled={savedKeys.has(`pron_${p.word}`)}
                    onClick={() =>
                      void saveMistakeCard(`pron_${p.word}`, {
                        word: p.word,
                        meaning: `Latih pengucapan (${p.correctIpa || 'IPA'})`,
                        ipa_phonetics: p.correctIpa || '',
                        notes: `Pronunciation tip: ${p.tip}`,
                        grammar_tag: 'Pronunciation',
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                  >
                    {savedKeys.has(`pron_${p.word}`) ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Tersimpan
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-3.5 w-3.5" /> SM-2
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Grammar Corrections */}
          {evaluation.grammarCorrections?.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-black text-duo-blue">
                🔧 Koreksi Grammar Spontan
              </h4>
              {evaluation.grammarCorrections.map((g, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-duo-line bg-duo-bg p-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    {g.grammarTag && (
                      <span className="mb-1 inline-block rounded bg-duo-yellow/15 px-2 py-0.5 text-[10px] font-extrabold text-duo-yellow">
                        {g.grammarTag}
                      </span>
                    )}
                    <div className="text-duo-red line-through">{g.spoken}</div>
                    <div className="mt-0.5 font-bold text-duo-green">
                      → {g.natural}
                    </div>
                    <div className="mt-1 text-xs text-duo-muted">💡 {g.reason}</div>
                  </div>
                  <button
                    type="button"
                    disabled={savedKeys.has(`gram_${i}`)}
                    onClick={() =>
                      void saveMistakeCard(`gram_${i}`, {
                        word: g.natural,
                        meaning: g.reason,
                        example: g.natural,
                        notes: `Koreksi dari: "${g.spoken}"`,
                        grammar_tag: g.grammarTag || 'Spoken Grammar',
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                  >
                    {savedKeys.has(`gram_${i}`) ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Tersimpan
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="h-3.5 w-3.5" /> SM-2
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Piggyback Suggested SM-2 Cards (0 extra AI calls) */}
          {evaluation.suggestedCards && evaluation.suggestedCards.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-black text-duo-green">
                📌 Kartu Rekomendasi SM-2 (Dari Sesimu)
              </h4>
              {evaluation.suggestedCards.map((card, i) => {
                const k = `sug_${card.word}_${i}`;
                return (
                  <div
                    key={k}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-duo-green/35 bg-duo-bg p-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-duo-text">{card.word}</b>
                        {card.ipa && (
                          <span className="font-mono text-xs text-duo-blue">
                            {card.ipa}
                          </span>
                        )}
                        <span className="text-xs text-duo-muted">
                          = {card.meaning}
                        </span>
                      </div>
                      {card.example && (
                        <div className="mt-1 text-xs italic text-duo-muted">
                          “{card.example}”
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={savedKeys.has(k)}
                      onClick={() =>
                        void saveMistakeCard(k, {
                          word: card.word,
                          meaning: card.meaning,
                          ipa_phonetics: card.ipa || '',
                          example: card.example || '',
                          exampleTranslation: card.exampleTranslation || '',
                          notes: card.notes || 'Speaking Mistake-to-SM2',
                          grammar_tag: card.grammarTag || 'Speaking',
                        })
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                    >
                      {savedKeys.has(k) ? (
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

          {/* Natural Native Version */}
          {evaluation.nativeVersion && (
            <div className="rounded-2xl border-2 border-duo-green/45 bg-duo-green/[0.08] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-black text-duo-green">
                  🌟 Natural Native Version (Dengarkan &amp; Tiru!)
                </h4>
                <button
                  type="button"
                  disabled={playingNative}
                  onClick={playNativeVersion}
                  className="inline-flex items-center gap-1.5 rounded-[2px] bg-duo-blue px-3 py-1.5 text-xs font-semibold text-[#0c1316] active:scale-95"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {playingNative ? 'Memutar...' : 'Putar Versi Native'}
                </button>
              </div>
              <p className="text-[15.5px] leading-relaxed text-duo-text">
                {evaluation.nativeVersion}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
