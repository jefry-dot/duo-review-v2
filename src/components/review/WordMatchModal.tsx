'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SmartAudioButton } from '@/components/ui/SmartAudioButton';
import {
  playSoundFx,
  speakBrowser,
  stopAllSmartAudio,
  stopBrowserSpeech,
} from '@/lib/audio-fx';
import {
  isSentenceCard,
  todayDateString,
  type VocabCard,
} from '@/types/database';

interface MatchItem {
  id: string;
  english: string;
  indonesian: string;
  ipa?: string;
  example?: string;
  exampleTranslation?: string;
}

interface SlotCell {
  item: MatchItem | null;
  status: 'idle' | 'matched_flash' | 'cleared' | 'wrong_flash';
}

type MatchFlowMode = 'stream' | 'rounds';

interface WordMatchModalProps {
  open: boolean;
  targetLang: string;
  /** Optional pre-supplied cards (e.g. from Vocab page current filter). If omitted, loads from /api/vocab. */
  cards?: VocabCard[];
  title?: string;
  onClose: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function shortenMeaning(raw: string): string {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 28) return cleaned;
  const firstClause = cleaned.split(/[;/]/)[0]?.trim() || cleaned;
  if (firstClause.length >= 3 && firstClause.length <= 32) return firstClause;
  const beforeComma = firstClause.split(',')[0]?.trim() || firstClause;
  if (beforeComma.length >= 3 && beforeComma.length <= 32) return beforeComma;
  return `${firstClause.slice(0, 29).trimEnd()}…`;
}

function prepareMatchDeck(rawCards: VocabCard[], maxPairs = 15): MatchItem[] {
  const today = todayDateString();

  const valid = rawCards.filter((c) => {
    const w = String(c.word || '').trim();
    const m = String(c.meaning || '').trim();
    return w.length > 0 && m.length > 0;
  });

  // Prefer single words & compact phrases (not full sentences) so tiles fit neatly
  const compact = valid.filter((c) => {
    const w = String(c.word || '').trim();
    return !isSentenceCard(w) && w.length <= 34;
  });

  const basePool =
    compact.length >= 3
      ? compact
      : valid.filter((c) => {
          const w = String(c.word || '').trim();
          return w.split(/\s+/).filter(Boolean).length <= 7 && w.length <= 54;
        });

  // Prioritize struggling / due / learning words first, with gentle randomness within each tier
  const tier1: VocabCard[] = []; // lapses > 0 or due today
  const tier2: VocabCard[] = []; // learning / new
  const tier3: VocabCard[] = []; // mature

  for (const card of basePool) {
    const due = String(card.due_date || '').slice(0, 10);
    if ((card.lapses || 0) > 0 || (due && due <= today)) {
      tier1.push(card);
    } else if ((card.interval_days || 0) < 21) {
      tier2.push(card);
    } else {
      tier3.push(card);
    }
  }

  const ordered = [...shuffle(tier1), ...shuffle(tier2), ...shuffle(tier3)];

  // Deduplicate by both English word AND Indonesian display meaning so pairs are never ambiguous
  const seenEn = new Set<string>();
  const seenId = new Set<string>();
  const deck: MatchItem[] = [];

  for (const card of ordered) {
    const en = String(card.word || '').trim();
    const id = shortenMeaning(card.meaning);
    const enKey = en.toLowerCase();
    const idKey = id.toLowerCase();
    if (!en || !id || seenEn.has(enKey) || seenId.has(idKey)) continue;
    seenEn.add(enKey);
    seenId.add(idKey);
    const rawExample = String(card.example || '').trim();
    const hasDistinctExample =
      rawExample.length > 0 && rawExample.toLowerCase() !== enKey;
    deck.push({
      id: card.id,
      english: en,
      indonesian: id,
      ipa: card.ipa_phonetics || undefined,
      example: hasDistinctExample ? rawExample : undefined,
      exampleTranslation: hasDistinctExample
        ? String(card.example_translation || '').trim() || undefined
        : undefined,
    });
    if (deck.length >= maxPairs) break;
  }

  return deck;
}

/**
 * Splits a small deck (3..9 items) into balanced rounds so we NEVER get a 1- or 2-pair lonely round.
 * Examples: 5 -> [5], 6 -> [3, 3], 7 -> [4, 3], 8 -> [4, 4], 9 -> [5, 4]
 */
function splitBalancedRounds(deck: MatchItem[]): MatchItem[][] {
  const n = deck.length;
  if (n <= 5) return [deck];
  const roundCount = Math.ceil(n / 5);
  const firstSize = Math.ceil(n / roundCount);
  const rounds: MatchItem[][] = [];
  let cursor = 0;
  for (let r = 0; r < roundCount; r++) {
    const remaining = n - cursor;
    const roundsLeft = roundCount - r;
    const size = r === 0 ? firstSize : Math.ceil(remaining / roundsLeft);
    rounds.push(deck.slice(cursor, cursor + size));
    cursor += size;
  }
  return rounds.filter((r) => r.length > 0);
}

function buildBoardSlots(items: MatchItem[]): {
  left: SlotCell[];
  right: SlotCell[];
} {
  const leftOrder = shuffle(items);
  let rightOrder = shuffle(items);

  // Avoid trivial straight-across alignment when >= 3 items
  if (items.length >= 3) {
    let attempts = 0;
    while (
      attempts < 6 &&
      leftOrder.every((item, idx) => rightOrder[idx]?.id === item.id)
    ) {
      rightOrder = shuffle(items);
      attempts += 1;
    }
  }

  return {
    left: leftOrder.map((item) => ({ item, status: 'idle' })),
    right: rightOrder.map((item) => ({ item, status: 'idle' })),
  };
}

export function WordMatchModal(props: WordMatchModalProps) {
  if (!props.open) return null;
  return <WordMatchModalContent {...props} />;
}

function WordMatchModalContent({
  targetLang,
  cards: suppliedCards,
  title,
  onClose,
}: WordMatchModalProps) {
  // Always start loading=true until deck initializes so /vocab never flashes empty state for 1 frame
  const [loading, setLoading] = useState(true);
  const [allCards, setAllCards] = useState<VocabCard[]>(suppliedCards || []);
  const [soundOn, setSoundOn] = useState(true);

  const [flowMode, setFlowMode] = useState<MatchFlowMode>('rounds');
  const [leftSlots, setLeftSlots] = useState<SlotCell[]>([]);
  const [rightSlots, setRightSlots] = useState<SlotCell[]>([]);
  const [selectedLeft, setSelectedLeft] = useState<number | null>(null);
  const [selectedRight, setSelectedRight] = useState<number | null>(null);

  const [totalTarget, setTotalTarget] = useState(0);
  const [matchedCount, setMatchedCount] = useState(0);
  const [mistakeCount, setMistakeCount] = useState(0);
  const [missedItems, setMissedItems] = useState<MatchItem[]>([]);
  const [roundNum, setRoundNum] = useState(1);
  const [totalRounds, setTotalRounds] = useState(1);
  const [done, setDone] = useState(false);

  // Mutable queue / round state kept in refs for crisp non-stale timeout callbacks
  const queueRef = useRef<MatchItem[]>([]);
  const roundsQueueRef = useRef<MatchItem[][]>([]);
  const leftRef = useRef<SlotCell[]>([]);
  const rightRef = useRef<SlotCell[]>([]);
  const flowModeRef = useRef<MatchFlowMode>('rounds');
  const timersRef = useRef<number[]>([]);
  const retriedIdsRef = useRef<Set<string>>(new Set());
  const doneRef = useRef(false);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const initGameFromCards = (sourceCards: VocabCard[]) => {
    clearAllTimers();
    stopBrowserSpeech();
    const deck = prepareMatchDeck(sourceCards, 15);
    retriedIdsRef.current = new Set();
    doneRef.current = false;

    if (deck.length < 3) {
      setTotalTarget(0);
      setLeftSlots([]);
      setRightSlots([]);
      leftRef.current = [];
      rightRef.current = [];
      queueRef.current = [];
      roundsQueueRef.current = [];
      setDone(false);
      setLoading(false);
      return;
    }

    // Adaptive mode: >= 10 words flows smoothly with live refills; 3..9 words plays balanced rounds
    const mode: MatchFlowMode = deck.length >= 10 ? 'stream' : 'rounds';
    flowModeRef.current = mode;
    setFlowMode(mode);

    let initialItems: MatchItem[];
    if (mode === 'stream') {
      initialItems = deck.slice(0, 5);
      queueRef.current = deck.slice(5);
      roundsQueueRef.current = [];
      setTotalRounds(1);
    } else {
      const rounds = splitBalancedRounds(deck);
      initialItems = rounds[0];
      roundsQueueRef.current = rounds.slice(1);
      queueRef.current = [];
      setTotalRounds(rounds.length);
    }

    const { left, right } = buildBoardSlots(initialItems);
    leftRef.current = left;
    rightRef.current = right;
    setLeftSlots(left);
    setRightSlots(right);

    setSelectedLeft(null);
    setSelectedRight(null);
    setTotalTarget(deck.length);
    setMatchedCount(0);
    setMistakeCount(0);
    setMissedItems([]);
    setRoundNum(1);
    setDone(false);
    setLoading(false);
  };

  useEffect(() => {
    let active = true;

    if (suppliedCards) {
      const t = window.setTimeout(() => {
        if (active) initGameFromCards(suppliedCards);
      }, 0);
      return () => {
        active = false;
        window.clearTimeout(t);
        clearAllTimers();
        stopBrowserSpeech();
      };
    }

    fetch(`/api/vocab?lang=${encodeURIComponent(targetLang)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { words?: VocabCard[] } | null) => {
        if (!active) return;
        const loaded = data?.words || [];
        setAllCards(loaded);
        initGameFromCards(loaded);
      })
      .catch(() => {
        if (active) {
          setAllCards([]);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      clearAllTimers();
      stopBrowserSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetLang]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopBrowserSpeech();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const tryRefillOrAdvance = () => {
    if (doneRef.current) return;

    const currLeft = leftRef.current;
    const currRight = rightRef.current;

    const clearedLeftIdxs: number[] = [];
    const clearedRightIdxs: number[] = [];
    currLeft.forEach((cell, i) => {
      if (cell.status === 'cleared') clearedLeftIdxs.push(i);
    });
    currRight.forEach((cell, i) => {
      if (cell.status === 'cleared') clearedRightIdxs.push(i);
    });

    const activeRemainingOnBoard = currLeft.filter(
      (c) => c.status !== 'cleared'
    ).length;

    const hasMore =
      flowModeRef.current === 'stream'
        ? queueRef.current.length > 0
        : roundsQueueRef.current.length > 0;

    // All pairs on board AND in queue are finished!
    if (activeRemainingOnBoard === 0 && !hasMore) {
      doneRef.current = true;
      setDone(true);
      playSoundFx('complete');
      return;
    }

    if (flowModeRef.current === 'stream') {
      const pairSlotsAvailable = Math.min(
        clearedLeftIdxs.length,
        clearedRightIdxs.length
      );
      // Refill when >= 2 slots are open, OR when only 1 item remains in queue and >= 1 slot is open
      // while other pairs are still on the board (so the last item blends in and never sits alone!)
      const shouldRefill =
        queueRef.current.length > 0 &&
        (pairSlotsAvailable >= 2 ||
          (queueRef.current.length === 1 && pairSlotsAvailable >= 1) ||
          activeRemainingOnBoard === 0);

      if (!shouldRefill) return;

      const countToDeal = Math.min(pairSlotsAvailable, queueRef.current.length);
      const activeIds = new Set(
        currLeft
          .filter((c) => c.status !== 'cleared' && c.item)
          .map((c) => c.item!.id)
      );

      const batch: MatchItem[] = [];
      const leftover: MatchItem[] = [];
      for (const item of queueRef.current) {
        if (batch.length < countToDeal && !activeIds.has(item.id)) {
          batch.push(item);
          activeIds.add(item.id);
        } else {
          leftover.push(item);
        }
      }
      queueRef.current = leftover;

      if (batch.length === 0) return;

      const chosenLeftIdxs = shuffle(clearedLeftIdxs).slice(0, batch.length);
      const chosenRightIdxs = shuffle(clearedRightIdxs).slice(0, batch.length);
      const rightShuffledBatch = shuffle(batch);

      const nextLeft = [...currLeft];
      const nextRight = [...currRight];
      batch.forEach((item, i) => {
        nextLeft[chosenLeftIdxs[i]] = { item, status: 'idle' };
      });
      rightShuffledBatch.forEach((item, i) => {
        nextRight[chosenRightIdxs[i]] = { item, status: 'idle' };
      });

      leftRef.current = nextLeft;
      rightRef.current = nextRight;
      setLeftSlots(nextLeft);
      setRightSlots(nextRight);
      return;
    }

    // Per-round mode: advance only once all slots on the current board are cleared
    if (activeRemainingOnBoard === 0 && roundsQueueRef.current.length > 0) {
      const nextBatch = roundsQueueRef.current[0];
      roundsQueueRef.current = roundsQueueRef.current.slice(1);
      const { left, right } = buildBoardSlots(nextBatch);
      leftRef.current = left;
      rightRef.current = right;
      setLeftSlots(left);
      setRightSlots(right);
      setRoundNum((r) => r + 1);
    }
  };

  const evaluatePair = (lIdx: number, rIdx: number) => {
    const lCell = leftRef.current[lIdx];
    const rCell = rightRef.current[rIdx];
    if (!lCell?.item || !rCell?.item) return;
    if (lCell.status !== 'idle' || rCell.status !== 'idle') return;

    const isMatch = lCell.item.id === rCell.item.id;
    setSelectedLeft(null);
    setSelectedRight(null);

    if (isMatch) {
      playSoundFx('correct');
      const nextLeft = [...leftRef.current];
      const nextRight = [...rightRef.current];
      nextLeft[lIdx] = { ...nextLeft[lIdx], status: 'matched_flash' };
      nextRight[rIdx] = { ...nextRight[rIdx], status: 'matched_flash' };
      leftRef.current = nextLeft;
      rightRef.current = nextRight;
      setLeftSlots(nextLeft);
      setRightSlots(nextRight);
      setMatchedCount((c) => c + 1);

      scheduleTimer(() => {
        const clearedLeft = [...leftRef.current];
        const clearedRight = [...rightRef.current];
        if (clearedLeft[lIdx]?.status === 'matched_flash') {
          clearedLeft[lIdx] = { ...clearedLeft[lIdx], status: 'cleared' };
        }
        if (clearedRight[rIdx]?.status === 'matched_flash') {
          clearedRight[rIdx] = { ...clearedRight[rIdx], status: 'cleared' };
        }
        leftRef.current = clearedLeft;
        rightRef.current = clearedRight;
        setLeftSlots(clearedLeft);
        setRightSlots(clearedRight);

        scheduleTimer(() => {
          tryRefillOrAdvance();
        }, 260);
      }, 360);
    } else {
      playSoundFx('wrong');
      setMistakeCount((m) => m + 1);

      const leftItem = lCell.item;
      const rightItem = rCell.item;
      setMissedItems((prev) => {
        const map = new Map(prev.map((x) => [x.id, x]));
        map.set(leftItem.id, leftItem);
        map.set(rightItem.id, rightItem);
        return Array.from(map.values());
      });

      // Only enqueue a retry while there are still other queued items so we never end with 1 lonely pair
      if (
        flowModeRef.current === 'stream' &&
        queueRef.current.length >= 2 &&
        !retriedIdsRef.current.has(leftItem.id)
      ) {
        retriedIdsRef.current.add(leftItem.id);
        queueRef.current = [...queueRef.current, leftItem];
        setTotalTarget((t) => t + 1);
      }

      const nextLeft = [...leftRef.current];
      const nextRight = [...rightRef.current];
      nextLeft[lIdx] = { ...nextLeft[lIdx], status: 'wrong_flash' };
      nextRight[rIdx] = { ...nextRight[rIdx], status: 'wrong_flash' };
      leftRef.current = nextLeft;
      rightRef.current = nextRight;
      setLeftSlots(nextLeft);
      setRightSlots(nextRight);

      scheduleTimer(() => {
        const resetLeft = [...leftRef.current];
        const resetRight = [...rightRef.current];
        if (resetLeft[lIdx]?.status === 'wrong_flash') {
          resetLeft[lIdx] = { ...resetLeft[lIdx], status: 'idle' };
        }
        if (resetRight[rIdx]?.status === 'wrong_flash') {
          resetRight[rIdx] = { ...resetRight[rIdx], status: 'idle' };
        }
        leftRef.current = resetLeft;
        rightRef.current = resetRight;
        setLeftSlots(resetLeft);
        setRightSlots(resetRight);
      }, 420);
    }
  };

  const handleTapLeft = (idx: number) => {
    const cell = leftRef.current[idx];
    if (!cell?.item || cell.status !== 'idle') return;

    if (selectedLeft === idx) {
      setSelectedLeft(null);
      return;
    }

    if (selectedRight !== null) {
      evaluatePair(idx, selectedRight);
    } else {
      setSelectedLeft(idx);
    }
  };

  const handleTapRight = (idx: number) => {
    const cell = rightRef.current[idx];
    if (!cell?.item || cell.status !== 'idle') return;

    if (soundOn) {
      const spokenWord = cell.item.english;
      window.setTimeout(() => speakBrowser(spokenWord, targetLang, 0.94), 0);
    }

    if (selectedRight === idx) {
      setSelectedRight(null);
      return;
    }

    if (selectedLeft !== null) {
      evaluatePair(selectedLeft, idx);
    } else {
      setSelectedRight(idx);
    }
  };

  const handleClose = () => {
    clearAllTimers();
    stopAllSmartAudio();
    onClose();
  };

  const progressPct =
    totalTarget > 0
      ? Math.min(100, Math.round((matchedCount / totalTarget) * 100))
      : 0;

  const accuracyPct =
    matchedCount + mistakeCount > 0
      ? Math.round((matchedCount / (matchedCount + mistakeCount)) * 100)
      : 100;

  const tileStyle = (
    status: SlotCell['status'],
    isSelected: boolean
  ): string => {
    if (status === 'cleared') {
      return 'border-duo-line/35 border-b-[3px] bg-transparent text-duo-muted/25 cursor-default pointer-events-none';
    }
    if (status === 'matched_flash') {
      return 'border-duo-green border-b-[3px] bg-duo-green/15 text-duo-green';
    }
    if (status === 'wrong_flash') {
      return 'border-duo-red border-b-[3px] bg-duo-red/15 text-duo-red';
    }
    if (isSelected) {
      return 'border-duo-blue border-b-[3px] bg-duo-blue/14 text-duo-blue';
    }
    return 'border-duo-line border-b-[3px] bg-duo-card text-duo-text hover:bg-[#1a282f] active:scale-[0.98]';
  };

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-[540px] flex-col overflow-hidden border border-duo-line bg-duo-bg"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Progress Header (clean dark bar, no timer) */}
        <div className="flex items-center gap-3 border-b border-duo-line px-4 py-3.5 sm:px-5">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] text-duo-muted transition hover:bg-duo-card hover:text-duo-text active:scale-[0.96]"
            aria-label="Tutup Cocokkan Kata"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="h-1.5 flex-1 overflow-hidden bg-duo-line">
            <div
              className="h-full bg-duo-blue transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-duo-muted">
            {matchedCount} / {totalTarget}
          </span>

          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-duo-line bg-duo-card text-duo-muted transition hover:border-duo-line-2 hover:text-duo-text active:scale-[0.96]"
            title={soundOn ? 'Matikan suara kata' : 'Nyalakan suara kata'}
            aria-label={soundOn ? 'Matikan suara kata' : 'Nyalakan suara kata'}
          >
            {soundOn ? (
              <Volume2 className="h-4 w-4 text-duo-blue" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
          {loading ? (
            <div className="space-y-3 py-8 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-duo-line border-t-duo-green" />
              <p className="text-xs text-duo-muted">Menyiapkan pasangan kata...</p>
            </div>
          ) : totalTarget < 3 ? (
            <div className="py-8 text-center">
              <p className="text-base font-bold text-duo-text">
                Butuh minimal 3 kosakata pendek dulu
              </p>
              <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-duo-muted">
                Tambahkan minimal 3 kata atau frasa pendek di tab Kosakata / setor SS Duolingo dulu (kalimat panjang dari tab Terjemah otomatis dilewati supaya muat rapi di tombol).
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="duo-btn duo-btn-primary mt-5 text-xs"
              >
                Mengerti
              </button>
            </div>
          ) : done ? (
            <div className="space-y-5 py-3 text-center animate-fade-in">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center border border-duo-green/35 bg-duo-green/12 text-duo-green">
                <CheckCircle2 className="h-6 w-6" />
              </div>

              <div>
                <h2 className="text-xl font-bold text-duo-text">
                  Cocokkan Kata Selesai!
                </h2>
                <p className="mt-1 text-xs text-duo-muted">
                  {matchedCount} pasang cocok · Akurasi{' '}
                  <b className="text-duo-green">{accuracyPct}%</b>
                </p>
              </div>

              {missedItems.length > 0 ? (
                <div className="border border-duo-line bg-duo-card p-4 text-left">
                  <div className="text-[11px] font-semibold tracking-wider text-duo-yellow uppercase">
                    Sempat Ketuker ({missedItems.length}) · Dengar &amp; Lihat Contohnya
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {missedItems.map((item) => {
                      const cleanExample = String(item.example || '').trim();
                      const cleanExampleTrans = String(
                        item.exampleTranslation || ''
                      ).trim();
                      return (
                        <div
                          key={item.id}
                          className="border border-duo-line bg-duo-card-sub px-3 py-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-sm font-semibold text-duo-text">
                                {item.english}
                              </span>
                              <span className="ml-2 text-xs text-duo-muted">
                                — {item.indonesian}
                              </span>
                            </div>
                            <SmartAudioButton
                              text={item.english}
                              targetLang={targetLang}
                              size="sm"
                              title={`Dengar kata ${item.english}`}
                            />
                          </div>

                          {cleanExample && (
                            <div className="mt-2 flex items-start justify-between gap-2 border-t border-duo-line/60 pt-2">
                              <div className="min-w-0 text-xs">
                                <p className="italic text-duo-text/90">
                                  “{cleanExample}”
                                </p>
                                {cleanExampleTrans && (
                                  <p className="mt-0.5 text-[11px] text-duo-muted">
                                    {cleanExampleTrans}
                                  </p>
                                )}
                              </div>
                              <SmartAudioButton
                                text={cleanExample}
                                targetLang={targetLang}
                                size="xs"
                                title="Dengar contoh kalimat"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="border border-duo-green/30 bg-duo-green/10 px-4 py-3 text-xs font-medium text-duo-green">
                  Mulus tanpa satu pun salah ketuk!
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => initGameFromCards(allCards)}
                  className="duo-btn duo-btn-primary text-xs"
                >
                  <RotateCcw className="h-4 w-4" />
                  Main Lagi
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="duo-btn duo-btn-secondary text-xs"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-duo-text sm:text-xl">
                  Ketuk pasangan yang cocok
                </h2>
                <p className="mt-0.5 text-xs text-duo-muted">
                  {title ? `${title} · ` : ''}
                  {flowMode === 'stream'
                    ? 'Kata baru muncul otomatis saat pasangan cocok'
                    : `Ronde ${roundNum} dari ${totalRounds}`}
                  {' · Santai tanpa timer'}
                </p>
              </div>

              {/* 2-Column Tactile Matching Grid */}
              <div className="grid grid-cols-2 gap-3">
                {/* Left Column: Indonesian */}
                <div className="space-y-2.5">
                  {leftSlots.map((cell, idx) => (
                    <button
                      key={`L-${idx}`}
                      type="button"
                      disabled={!cell.item || cell.status !== 'idle'}
                      onClick={() => handleTapLeft(idx)}
                      className={`flex min-h-[60px] w-full cursor-pointer items-center justify-center rounded-[2px] border px-3 py-2.5 text-center text-sm font-semibold leading-snug transition-colors duration-75 select-none ${tileStyle(
                        cell.status,
                        selectedLeft === idx
                      )}`}
                    >
                      <span className="line-clamp-2">
                        {cell.item?.indonesian || ''}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Right Column: English */}
                <div className="space-y-2.5">
                  {rightSlots.map((cell, idx) => (
                    <button
                      key={`R-${idx}`}
                      type="button"
                      disabled={!cell.item || cell.status !== 'idle'}
                      onClick={() => handleTapRight(idx)}
                      className={`flex min-h-[60px] w-full cursor-pointer items-center justify-center rounded-[2px] border px-3 py-2.5 text-center text-sm font-semibold leading-snug transition-colors duration-75 select-none ${tileStyle(
                        cell.status,
                        selectedRight === idx
                      )}`}
                    >
                      <span className="line-clamp-2">
                        {cell.item?.english || ''}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
