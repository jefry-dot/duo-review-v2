'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  FileText,
  Headphones,
  Lock,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  getCachedTtsAudio,
  playSoundFx,
  setCachedTtsAudio,
  speakBrowser,
} from '@/lib/audio-fx';
import { isAnswerMatch } from '@/lib/answer-matcher';
import type {
  ToeflQuestionItem,
  ToeflVocabSave,
} from '@/components/toefl/ReadingSplitView';

export interface ListeningTurn {
  speaker: string;
  text: string;
  style?: string;
}

interface AudioOnlyListeningPlayerProps {
  dialogueTitle: string;
  topicTag: string;
  context: string;
  turns: ListeningTurn[];
  questions: ToeflQuestionItem[];
  onSaveVocab: (vocab: ToeflVocabSave, unit: string) => Promise<boolean>;
  onFinish: (correctCount: number, totalQuestions: number) => void;
}

const SPEEDS = [0.85, 1.0, 1.15] as const;

export function AudioOnlyListeningPlayer({
  dialogueTitle,
  topicTag,
  context,
  turns,
  questions,
  onSaveVocab,
  onFinish,
}: AudioOnlyListeningPlayerProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [ttsModelLabel, setTtsModelLabel] = useState('');
  const [fallbackMode, setFallbackMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1.0);
  const [playCount, setPlayCount] = useState(0);
  const [notes, setNotes] = useState('');

  // Question progress
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [allCompleted, setAllCompleted] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const countedPlayRef = useRef(false);

  // Stop browser speechSynthesis cleanly when leaving the Listening tab
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Build deterministic cache key for this dialogue
  const cacheKey = `toefl_listen_${dialogueTitle}_${turns.map((t) => t.text.slice(0, 12)).join('_')}`;

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.playbackRate = speed;
    }
  }, [speed]);

  // Generate or retrieve multi-speaker audio from IndexedDB / Gemini 3.8 TTS
  const ensureAndPlayAudio = async () => {
    if (audioUrl && audioElRef.current) {
      if (isPlaying) {
        audioElRef.current.pause();
        setIsPlaying(false);
      } else {
        audioElRef.current.playbackRate = speed;
        await audioElRef.current.play();
        setIsPlaying(true);
      }
      return;
    }

    setAudioLoading(true);
    try {
      const cached = await getCachedTtsAudio(cacheKey);
      if (cached) {
        setAudioUrl(cached);
        setTtsModelLabel('Cached Gemini 3.8 TTS (0 Kuota)');
        setAudioLoading(false);
        return;
      }

      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'multi',
          turns,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          audioDataUrl: string;
          model?: string;
        };
        setAudioUrl(data.audioDataUrl);
        setTtsModelLabel(data.model || 'gemini-3.8-flash-tts');
        await setCachedTtsAudio(cacheKey, data.audioDataUrl);
        setFallbackMode(false);
      } else {
        // Fallback cleanly to sequential browser speech if TTS key missing/busy
        setFallbackMode(true);
        const fullText = turns.map((t) => t.text).join('. ');
        speakBrowser(fullText, 'English', speed);
        setPlayCount((c) => c + 1);
      }
    } catch {
      setFallbackMode(true);
      const fullText = turns.map((t) => t.text).join('. ');
      speakBrowser(fullText, 'English', speed);
      setPlayCount((c) => c + 1);
    } finally {
      setAudioLoading(false);
    }
  };

  useEffect(() => {
    const el = audioElRef.current;
    if (audioUrl && el) {
      countedPlayRef.current = false;
      el.playbackRate = speed;
      el.play().catch(() => undefined);
      return () => {
        el.pause();
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  const currentQ = questions[qIdx];
  const answered = picked !== null;
  const isOk =
    Boolean(currentQ) &&
    answered &&
    isAnswerMatch(currentQ.options[picked], currentQ.answer);

  return (
    <div className="space-y-4">
      {/* AUDIO-ONLY PLAYER & NOTE-TAKING */}
      <div className="duo-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-duo-blue/40 bg-duo-blue/15 px-3 py-0.5 text-xs font-black text-duo-blue">
              <Headphones className="h-3.5 w-3.5" />
              Audio-Only Multi-Speaker Listening (Man &amp; Woman)
            </span>
            <h2 className="mt-1.5 text-lg font-black text-duo-text">
              {dialogueTitle}
            </h2>
            <p className="text-xs text-duo-muted">{context}</p>
          </div>

          <div className="flex items-center gap-1.5">
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold transition ${
                  speed === sp
                    ? 'border-duo-blue bg-duo-blue text-white'
                    : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        {/* Audio Control Stage */}
        <div className="duo-card-sub mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={audioLoading}
              onClick={ensureAndPlayAudio}
              className="duo-btn duo-btn-blue min-w-[160px]"
            >
              {audioLoading ? (
                <span>Membuat Audio HD...</span>
              ) : isPlaying ? (
                <>
                  <Pause className="h-4 w-4" /> Jeda Audio
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />{' '}
                  {audioUrl ? 'Putar Dialog' : 'Generate & Putar'}
                </>
              )}
            </button>

            {audioUrl && (
              <button
                type="button"
                onClick={() => {
                  if (audioElRef.current) {
                    countedPlayRef.current = false;
                    audioElRef.current.currentTime = 0;
                    audioElRef.current.playbackRate = speed;
                    void audioElRef.current.play();
                  }
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-duo-line text-duo-muted hover:border-duo-blue hover:text-duo-text"
                title="Putar ulang dari awal"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="text-right text-xs text-duo-muted">
            {ttsModelLabel && (
              <div className="font-bold text-duo-green">🎙️ {ttsModelLabel}</div>
            )}
            {fallbackMode && (
              <div className="font-bold text-duo-yellow">
                🔊 Fallback Browser Speech (set GEMINI_API_KEYS untuk suara 2 speaker asli)
              </div>
            )}
            <div>Diputar: {playCount}x</div>
          </div>

          {audioUrl && (
            <audio
              ref={audioElRef}
              src={audioUrl}
              onEnded={() => {
                countedPlayRef.current = false;
                setIsPlaying(false);
              }}
              onPause={() => setIsPlaying(false)}
              onPlay={() => {
                setIsPlaying(true);
                if (!countedPlayRef.current) {
                  countedPlayRef.current = true;
                  setPlayCount((c) => c + 1);
                }
              }}
              className="w-full"
              controls
            />
          )}
        </div>

        {/* Note-Taking Box (Replaces Transcript While Answering!) */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-extrabold text-duo-yellow uppercase">
              📝 Kotak Note-Taking (Catat kata kunci saat mendengar!)
            </label>
            {!allCompleted ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-duo-muted">
                <Lock className="h-3 w-3" /> Transkrip terkunci sampai soal dijawab
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-duo-blue/50 bg-duo-blue/12 px-2.5 py-1 text-xs font-extrabold text-duo-blue"
              >
                <FileText className="h-3.5 w-3.5" />
                {showTranscript ? 'Sembunyikan Transkrip' : '📄 Lihat Transkrip'}
              </button>
            )}
          </div>

          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catat: Who? Problem? Solution? Idiom yang terdengar..."
            className="duo-input min-h-[78px] text-sm"
          />
        </div>

        {/* Unlocked Transcript Drawer (ONLY visible after answering!) */}
        {allCompleted && showTranscript && (
          <div className="mt-4 space-y-2 rounded-2xl border-2 border-duo-blue/35 bg-duo-bg p-4 animate-fade-in">
            <div className="text-xs font-black text-duo-blue uppercase">
              📄 Transkrip Lengkap Dialog
            </div>
            {turns.map((t, idx) => (
              <div key={idx} className="text-sm leading-relaxed">
                <span
                  className={`font-black ${
                    t.speaker.toLowerCase().includes('woman')
                      ? 'text-duo-yellow'
                      : 'text-duo-blue'
                  }`}
                >
                  {t.speaker}:
                </span>{' '}
                <span className="text-duo-text">{t.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LISTENING QUESTIONS */}
      {currentQ && (
        <div className="duo-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <span className="rounded-full border border-duo-yellow/45 bg-duo-yellow/12 px-3 py-1 text-xs font-extrabold text-duo-yellow">
              {currentQ.skillTag || 'TOEFL Listening'}
            </span>
            <span className="text-xs font-extrabold text-duo-muted">
              Soal {qIdx + 1} / {questions.length}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-duo-blue/35 border-l-4 border-l-duo-blue bg-duo-blue/[0.08] p-4 text-base font-bold text-duo-text">
            {currentQ.question}
          </div>

          <div className="space-y-2.5">
            {currentQ.options.map((opt, idx) => {
              const isRight = answered && isAnswerMatch(opt, currentQ.answer);
              const isWrong = answered && picked === idx && !isRight;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answered}
                  onClick={() => {
                    setPicked(idx);
                    const ok = isAnswerMatch(opt, currentQ.answer);
                    if (ok) {
                      setCorrectCount((c) => c + 1);
                    } else if (currentQ.skillTag) {
                      void fetch('/api/error-patterns', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          grammarTag: currentQ.skillTag,
                          sourceModule: 'toefl_listening',
                          example: currentQ.question.slice(0, 140),
                        }),
                      }).catch(() => undefined);
                    }
                    if (qIdx + 1 >= questions.length) {
                      setAllCompleted(true);
                    }
                    playSoundFx(ok ? 'correct' : 'wrong');
                  }}
                  className={`block w-full rounded-xl border-2 px-4 py-3 text-left text-base font-bold transition ${
                    isRight
                      ? 'border-duo-green bg-duo-green/15 text-duo-text'
                      : isWrong
                        ? 'border-duo-red bg-duo-red/15 text-duo-text'
                        : 'border-duo-line bg-duo-bg text-duo-text hover:border-duo-blue/60'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className="space-y-3 animate-fade-in">
              <div
                className={`duo-feedback-box ${
                  isOk ? 'duo-feedback-ok' : 'duo-feedback-bad'
                }`}
              >
                <h3 className="mb-1.5 text-lg font-black">
                  {isOk
                    ? '✅ Tepat Sekali!'
                    : `❌ Belum Tepat (Jawaban: ${currentQ.answer})`}
                </h3>
                <p>
                  ⚡ <b className="text-duo-yellow">Pembahasan:</b>{' '}
                  {currentQ.trick}
                </p>

                {currentQ.vocabToSave?.word && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-duo-line/70 pt-3 text-sm">
                    <div>
                      📌 <b>{currentQ.vocabToSave.word}</b> ={' '}
                      {currentQ.vocabToSave.meaning}
                    </div>
                    <button
                      type="button"
                      disabled={savedWords.has(currentQ.vocabToSave.word)}
                      onClick={async () => {
                        const ok = await onSaveVocab(
                          currentQ.vocabToSave!,
                          `TOEFL Listening • ${topicTag || dialogueTitle}`
                        );
                        if (ok) {
                          setSavedWords((p) =>
                            new Set(p).add(currentQ.vocabToSave!.word)
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                    >
                      {savedWords.has(currentQ.vocabToSave.word) ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Tersimpan
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" /> Simpan ke Review
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (qIdx + 1 < questions.length) {
                    setQIdx((i) => i + 1);
                    setPicked(null);
                  } else {
                    onFinish(correctCount, questions.length);
                  }
                }}
                className="duo-btn duo-btn-primary w-full"
              >
                {qIdx + 1 < questions.length
                  ? 'Soal Berikutnya ➡️'
                  : 'Selesai & Simpan Skor Listening 🏆'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
