'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, Sparkles, Volume2 } from 'lucide-react';
import { AudioRecorder } from './AudioRecorder';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import {
  getCachedTtsAudio,
  playSoundFx,
  setCachedTtsAudio,
  speakBrowser,
} from '@/lib/audio-fx';
import { todayDateString, type SuggestedVocabCard, type VocabCard } from '@/types/database';

interface ShadowSentence {
  id: string;
  label: string;
  sentence: string;
  ipa: string;
  translation: string;
  focusTip: string;
  lang: string;
}

const DEFAULT_SHADOWING_DRILLS: ShadowSentence[] = [
  {
    id: 'sh_1',
    label: 'Word Stress & Linking',
    sentence: 'Technological change is inevitable in modern academic environments.',
    ipa: '/ˌtek.nəˈlɑː.dʒɪ.kəl tʃeɪndʒ ɪz ɪnˈev.ɪ.tə.bəl ɪn ˈmɑː.dərn ˌæk.əˈdem.ɪk ɪnˈvaɪ.rən.mənts/',
    translation: 'Perubahan teknologi tidak terhindarkan di lingkungan akademik modern.',
    focusTip: 'Tekankan suku kata "EV" pada in-EV-itable dan sambungkan "change is inevitable".',
    lang: 'English',
  },
  {
    id: 'sh_2',
    label: 'TH Sound & Fluency',
    sentence: 'Although the weather was freezing, the researchers gathered thorough data.',
    ipa: '/ɔːlˈðoʊ ðə ˈweð.ər wəz ˈfriː.zɪŋ, ðə rɪˈsɜːr.tʃərz ˈɡæð.ərd ˈθɜːr.oʊ ˈdeɪ.tə/',
    translation: 'Meskipun cuaca sangat dingin, para peneliti mengumpulkan data menyeluruh.',
    focusTip: 'Bedakan bunyi /ð/ bersuara (although, the, weather, gathered) dan /θ/ tanpa getar (thorough).',
    lang: 'English',
  },
  {
    id: 'sh_3',
    label: 'TOEFL Spoken Transition',
    sentence: 'From my perspective, studying in a quiet library significantly boosts concentration.',
    ipa: '/frʌm maɪ pərˈspek.tɪv, ˈstʌd.i.ɪŋ ɪn ə ˈkwaɪ.ət ˈlaɪ.brer.i sɪɡˈnɪf.ɪ.kənt.li buːsts ˌkɑːn.sənˈtreɪ.ʃən/',
    translation: 'Menurut sudut pandang saya, belajar di perpustakaan tenang meningkatkan fokus secara signifikan.',
    focusTip: 'Beri jeda micro-pause setelah "perspective," lalu ucapkan "significantly" dengan tegas pada "-NIF-".',
    lang: 'English',
  },
  {
    id: 'sh_4',
    label: 'Daily Natural Linking',
    sentence: 'Could you let me know whether the assignment deadline has been extended?',
    ipa: '/kʊdʒu let mi noʊ ˈweð.ər ði əˈsaɪn.mənt ˈded.laɪn hæz bɪn ɪkˈsten.dɪd/',
    translation: 'Bisakah kamu beri tahu apakah tenggat tugasnya sudah diperpanjang?',
    focusTip: 'Latih linking alami "Could you" (/kʊdʒu/) dengan intonasi naik di akhir kalimat tanya.',
    lang: 'English',
  },
];

interface ShadowEvalResult {
  transcript: string;
  overallScore: number;
  pronunciationScore: number;
  fluencyScore: number;
  pronunciationIssues: Array<{
    word: string;
    heardAs: string;
    correctIpa: string;
    tip: string;
  }>;
  suggestedCards?: SuggestedVocabCard[];
  coachSummary: string;
}

export function ShadowingDrill() {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [drills, setDrills] = useState<ShadowSentence[]>(DEFAULT_SHADOWING_DRILLS);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [slowMode, setSlowMode] = useState(false);
  const [playingModel, setPlayingModel] = useState(false);

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [result, setResult] = useState<ShadowEvalResult | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const modelAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopModelAudio = useCallback(() => {
    if (modelAudioRef.current) {
      modelAudioRef.current.pause();
      modelAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingModel(false);
  }, []);

  useEffect(() => {
    return () => stopModelAudio();
  }, [stopModelAudio]);

  // Pull up to 6 items from user's own vocab cards (with example sentence or word itself)!
  useEffect(() => {
    let active = true;
    fetch(`/api/vocab?lang=${encodeURIComponent(profile.target_lang)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { words?: VocabCard[] } | null) => {
        if (!active) return;
        const custom = (d?.words || [])
          .filter((w) => w.word && w.word.trim().length > 0)
          .slice(0, 6)
          .map((w) => {
            const hasExample = Boolean(w.example && w.example.trim().length > 8);
            return {
              id: `vocab_${w.id}`,
              label: `Kataku: ${w.word}`,
              sentence: hasExample ? w.example : w.word,
              ipa: w.ipa_phonetics || '',
              translation: hasExample
                ? w.example_translation || `${w.word} = ${w.meaning}`
                : w.meaning,
              focusTip: `Fokus ucapkan "${w.word}"${w.ipa_phonetics ? ` (${w.ipa_phonetics})` : ''} dengan jelas dan santai.`,
              lang: profile.target_lang,
            };
          });
        if (custom.length) {
          setDrills([...custom, ...DEFAULT_SHADOWING_DRILLS.slice(0, 2)]);
        } else {
          setDrills(DEFAULT_SHADOWING_DRILLS);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [profile.target_lang]);

  const active = drills[selectedIdx] || drills[0];

  const playModelAudio = async () => {
    if (!active || playingModel) return;
    setPlayingModel(true);
    const cacheKey = `shadow_tts_${active.sentence}`;

    try {
      let dataUrl = await getCachedTtsAudio(cacheKey);
      if (!dataUrl) {
        const res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'single',
            text: active.sentence,
            voice: 'Kore',
            style: 'clear, articulate native speaker pronunciation for shadowing practice',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { audioDataUrl: string };
          dataUrl = data.audioDataUrl;
          await setCachedTtsAudio(cacheKey, dataUrl);
        }
      }

      if (dataUrl) {
        const audio = new Audio(dataUrl);
        modelAudioRef.current = audio;
        audio.playbackRate = slowMode ? 0.82 : 1.0;
        audio.onended = () => {
          modelAudioRef.current = null;
          setPlayingModel(false);
        };
        audio.onerror = () => {
          modelAudioRef.current = null;
          setPlayingModel(false);
        };
        await audio.play();
        return;
      }
    } catch {
      // Fall back to browser speech
    }

    speakBrowser(active.sentence, active.lang, slowMode ? 0.78 : 0.95);
    setPlayingModel(false);
  };

  const evaluateShadowing = async () => {
    if (!recordedBlob || !active) return;
    setEvaluating(true);
    try {
      const fd = new FormData();
      const ext = recordedBlob.type.includes('mp4') ? 'm4a' : 'webm';
      fd.append('audio', recordedBlob, `shadowing.${ext}`);
      fd.append('mode', 'shadowing');
      fd.append('promptText', `Shadowing practice: repeat "${active.sentence}"`);
      fd.append('targetSentence', active.sentence);
      fd.append('topicTag', active.label);
      fd.append('evalLang', active.lang);
      fd.append('durationSeconds', String(recordedDuration));
      fd.append('date', todayDateString());

      const res = await fetch('/api/ai/speaking-eval', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menilai pengucapan.');
        return;
      }
      setResult(data.evaluation as ShadowEvalResult);
      setSavedKeys(new Set());
      playSoundFx((data.evaluation?.overallScore ?? 0) >= 70 ? 'correct' : 'wrong');
    } catch {
      toast('Gagal mengirim rekaman suara.');
    } finally {
      setEvaluating(false);
    }
  };

  const saveShadowCard = async (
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
          unit: 'Shadowing Pronunciation',
          source_module: 'shadowing',
          grammar_tag: item.grammar_tag || 'Pronunciation',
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
            ? `"${item.word}" tersimpan ke SM-2 Review! ✅`
            : `"${item.word}" sudah ada di SM-2 Review.`
        );
      } else {
        toast(data.error || 'Gagal menyimpan kata.');
      }
    } catch {
      toast('Gagal menghubungi server.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="duo-card p-5 sm:p-6">
        <h2 className="text-lg font-black text-duo-text">
          🗣️ Shadowing Lab (Tiru Intonasi &amp; Stress)
        </h2>
        <p className="mt-0.5 text-xs text-duo-muted">
          1. Dengarkan suara native · 2. Rekam suaramu menirukan persis · 3. AI evaluasi pengucapan per kata!
        </p>

        {/* Sentence Picker */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {drills.map((d, idx) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                stopModelAudio();
                setSelectedIdx(idx);
                setRecordedBlob(null);
                setResult(null);
              }}
              className={`shrink-0 rounded-full border-2 px-3 py-1 text-xs font-extrabold transition ${
                selectedIdx === idx
                  ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                  : 'border-duo-line bg-duo-bg text-duo-muted hover:text-duo-text'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        {/* Target Sentence Display */}
        {active && (
          <div className="duo-card-sub mt-4 space-y-3 p-5">
            <div className="text-xl font-black leading-relaxed text-duo-text">
              “{active.sentence}”
            </div>
            {active.ipa && (
              <div className="rounded-xl bg-duo-bg px-3 py-2 font-mono text-xs leading-relaxed text-duo-blue">
                {active.ipa}
              </div>
            )}
            <div className="text-sm italic text-duo-muted">
              {active.translation}
            </div>
            <div className="text-xs font-bold text-duo-yellow">
              💡 {active.focusTip}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={playingModel}
                onClick={playModelAudio}
                className="duo-btn duo-btn-blue text-xs"
              >
                <Volume2 className="h-4 w-4" />
                {playingModel ? 'Memutar Suara...' : 'Putar Contoh Native'}
              </button>
              <button
                type="button"
                onClick={() => setSlowMode((v) => !v)}
                className={`rounded-xl border-2 px-3 py-2 text-xs font-extrabold transition ${
                  slowMode
                    ? 'border-duo-yellow bg-duo-yellow/15 text-duo-yellow'
                    : 'border-duo-line bg-duo-bg text-duo-muted'
                }`}
              >
                🐢 Mode Lambat: {slowMode ? 'ON (0.82x)' : 'OFF (1.0x)'}
              </button>
            </div>
          </div>
        )}

        {/* Recorder */}
        <div className="mt-4 space-y-3 border-t border-duo-line pt-4">
          <div className="text-xs font-extrabold text-duo-muted uppercase">
            Langkah 2: Rekam Suaramu
          </div>
          <AudioRecorder
            key={active.id}
            maxSeconds={25}
            disabled={evaluating}
            onRecorded={(blob, dur) => {
              setRecordedBlob(blob);
              setRecordedDuration(dur);
              setResult(null);
            }}
          />

          {recordedBlob && (
            <button
              type="button"
              disabled={evaluating}
              onClick={evaluateShadowing}
              className="duo-btn duo-btn-primary w-full"
            >
              <Sparkles className="h-4 w-4" />
              {evaluating
                ? 'Gemini 3.8 Flash sedang mendengarkan & mengevaluasi...'
                : 'Evaluasi Pengucapan Sekarang ✨'}
            </button>
          )}
        </div>
      </div>

      {/* Shadowing Evaluation Result */}
      {result && (
        <div className="duo-card space-y-4 p-5 sm:p-6 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-duo-blue uppercase">
                Hasil Evaluasi Shadowing
              </div>
              <div className="mt-1 text-2xl font-black text-duo-green">
                Skor {result.overallScore} / 100
              </div>
            </div>
            <div className="flex gap-2 text-center text-xs">
              <div className="rounded-xl border border-duo-line bg-duo-bg px-3.5 py-2">
                <div className="text-base font-black text-duo-blue">
                  {result.pronunciationScore}%
                </div>
                <div className="text-[10px] text-duo-muted">Pronunciation</div>
              </div>
              <div className="rounded-xl border border-duo-line bg-duo-bg px-3.5 py-2">
                <div className="text-base font-black text-duo-yellow">
                  {result.fluencyScore}%
                </div>
                <div className="text-[10px] text-duo-muted">Fluency</div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-duo-line bg-duo-bg p-3.5 text-sm">
            <div className="mb-1 text-xs font-extrabold text-duo-muted uppercase">
              🎙️ Yang Terdengar dari Rekamanmu (Verbatim):
            </div>
            <p className="font-semibold text-duo-text">“{result.transcript}”</p>
          </div>

          <p className="text-base leading-relaxed text-duo-text">
            {result.coachSummary}
          </p>

          {result.pronunciationIssues?.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-black text-duo-yellow">
                🎯 Perbaikan Pengucapan Per Kata
              </h3>
              {result.pronunciationIssues.map((iss, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-duo-line bg-duo-bg p-3 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-duo-text">{iss.word}</b>
                      <span className="font-mono text-xs text-duo-blue">
                        {iss.correctIpa}
                      </span>
                      {iss.heardAs && (
                        <span className="text-xs text-duo-red">
                          (terdengar: “{iss.heardAs}”)
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-duo-muted">💡 {iss.tip}</div>
                  </div>
                  <button
                    type="button"
                    disabled={savedKeys.has(`sh_${iss.word}`)}
                    onClick={() =>
                      void saveShadowCard(`sh_${iss.word}`, {
                        word: iss.word,
                        meaning: `Latih pelafalan (${iss.correctIpa || 'IPA'})`,
                        ipa_phonetics: iss.correctIpa || '',
                        example: active?.sentence || '',
                        exampleTranslation: active?.translation || '',
                        notes: `Shadowing tip: ${iss.tip}`,
                        grammar_tag: 'Pronunciation',
                      })
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-duo-green/60 bg-duo-green/12 px-2.5 py-1 text-xs font-extrabold text-duo-green"
                  >
                    {savedKeys.has(`sh_${iss.word}`) ? (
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

          {result.suggestedCards && result.suggestedCards.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-black text-duo-green">
                📌 Kartu Rekomendasi SM-2
              </h3>
              {result.suggestedCards.map((card, i) => {
                const k = `sh_sug_${card.word}_${i}`;
                return (
                  <div
                    key={k}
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
                    </div>
                    <button
                      type="button"
                      disabled={savedKeys.has(k)}
                      onClick={() =>
                        void saveShadowCard(k, {
                          word: card.word,
                          meaning: card.meaning,
                          ipa_phonetics: card.ipa || '',
                          example: card.example || active?.sentence || '',
                          exampleTranslation:
                            card.exampleTranslation || active?.translation || '',
                          notes: card.notes || 'Shadowing Mistake-to-SM2',
                          grammar_tag: card.grammarTag || 'Pronunciation',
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
                          <BookmarkPlus className="h-3.5 w-3.5" /> SM-2
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
