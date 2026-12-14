'use client';

import React, { useMemo } from 'react';
import { Volume2 } from 'lucide-react';
import { speakBrowser } from '@/lib/audio-fx';
import type { VocabCard } from '@/types/database';

export type WordKnowledgeStatus = 'mastered' | 'learning' | 'struggling' | 'new';

export interface ClickedTokenPayload {
  word: string;
  normalized: string;
  sentence: string;
  existingCard: VocabCard | null;
}

interface InteractiveTextProps {
  body: string;
  targetLang: string;
  vocabMap: Map<string, VocabCard>;
  selectedNormalized: string | null;
  highlightEnabled: boolean;
  fontSize: 'sm' | 'md' | 'lg';
  onSelectWord: (payload: ClickedTokenPayload) => void;
}

/**
 * Lightweight English stemmer so inflected words in real passages (e.g. "mitigates",
 * "studied", "working") still recognize the learner's saved root card in /vocab.
 */
export function lookupVocabCard(
  normalized: string,
  vocabMap: Map<string, VocabCard>
): VocabCard | null {
  if (!normalized) return null;
  const exact = vocabMap.get(normalized);
  if (exact) return exact;

  const candidates: string[] = [];
  if (normalized.endsWith('ies') && normalized.length > 4) {
    candidates.push(`${normalized.slice(0, -3)}y`);
  }
  if (normalized.endsWith('es') && normalized.length > 3) {
    candidates.push(normalized.slice(0, -2));
  }
  if (
    normalized.endsWith('s') &&
    normalized.length > 3 &&
    !normalized.endsWith('ss')
  ) {
    candidates.push(normalized.slice(0, -1));
  }
  if (normalized.endsWith('ied') && normalized.length > 4) {
    candidates.push(`${normalized.slice(0, -3)}y`);
  }
  if (normalized.endsWith('ed') && normalized.length > 4) {
    candidates.push(normalized.slice(0, -2));
    candidates.push(normalized.slice(0, -1));
  }
  if (normalized.endsWith('ing') && normalized.length > 5) {
    const stem = normalized.slice(0, -3);
    candidates.push(stem);
    candidates.push(`${stem}e`);
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      candidates.push(stem.slice(0, -1));
    }
  }

  for (const c of candidates) {
    const hit = vocabMap.get(c);
    if (hit) return hit;
  }
  return null;
}

export function getCardStatus(card: VocabCard | null): WordKnowledgeStatus {
  if (!card) return 'new';
  if ((card.lapses || 0) >= 2) return 'struggling';
  if ((card.interval_days || 0) >= 21) return 'mastered';
  return 'learning';
}

interface ParsedParagraph {
  raw: string;
  sentences: Array<{
    text: string;
    tokens: Array<{
      raw: string;
      isWord: boolean;
      normalized: string;
    }>;
  }>;
}

function splitParagraphs(body: string): ParsedParagraph[] {
  const paras = String(body || '')
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  return paras.map((para) => {
    const rawSentences = para.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [para];
    const sentences = rawSentences.map((s) => {
      const trimmedSentence = s.trim();
      const parts = s.split(/([A-Za-z][A-Za-z'-]*[A-Za-z]|[A-Za-z])/g);
      const tokens = parts
        .filter((part) => part.length > 0)
        .map((part) => {
          const isWord = /^[A-Za-z][A-Za-z'-]*$/.test(part);
          const normalized = isWord
            ? part.toLowerCase().replace(/^'+|'+$/g, '')
            : '';
          return { raw: part, isWord, normalized };
        });
      return { text: trimmedSentence, tokens };
    });

    return { raw: para, sentences };
  });
}

const FONT_SIZE_CLASS: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'text-[15px] leading-[1.8]',
  md: 'text-[17px] leading-[1.85]',
  lg: 'text-[19px] leading-[1.9]',
};

export function InteractiveText({
  body,
  targetLang,
  vocabMap,
  selectedNormalized,
  highlightEnabled,
  fontSize,
  onSelectWord,
}: InteractiveTextProps) {
  const parsed = useMemo(() => splitParagraphs(body), [body]);

  if (parsed.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-duo-muted">
        Teks kosong. Pilih bacaan kurasi atau tempel paragraf Bahasa Inggris.
      </div>
    );
  }

  return (
    <div className={`space-y-5 text-duo-text ${FONT_SIZE_CLASS[fontSize]}`}>
      {parsed.map((para, pIdx) => (
        <div
          key={pIdx}
          className="group relative rounded-2xl border border-duo-line/60 bg-duo-bg/60 p-4 sm:p-5"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-black tracking-wider text-duo-muted uppercase">
              Paragraf {pIdx + 1}
            </span>
            <button
              type="button"
              onClick={() => speakBrowser(para.raw, targetLang, 0.92)}
              className="inline-flex items-center gap-1 rounded-lg border border-duo-line bg-duo-card-sub px-2 py-1 text-[11px] font-extrabold text-duo-blue transition hover:border-duo-blue"
              title="Dengarkan paragraf ini (Gratis)"
            >
              <Volume2 className="h-3.5 w-3.5" /> Dengarkan
            </button>
          </div>

          <p>
            {para.sentences.map((sent, sIdx) => (
              <React.Fragment key={sIdx}>
                {sent.tokens.map((tok, tIdx) => {
                  if (!tok.isWord || !tok.normalized) {
                    return <React.Fragment key={tIdx}>{tok.raw}</React.Fragment>;
                  }

                  const card = lookupVocabCard(tok.normalized, vocabMap);
                  const status = getCardStatus(card);
                  const isSelected = selectedNormalized === tok.normalized;

                  let tokenCls =
                    'cursor-pointer rounded px-0.5 transition-colors ';
                  if (isSelected) {
                    tokenCls +=
                      'bg-duo-yellow/25 text-duo-yellow font-extrabold ring-1 ring-duo-yellow/60';
                  } else if (!highlightEnabled) {
                    tokenCls += 'hover:bg-duo-blue/20 hover:text-duo-blue';
                  } else if (status === 'mastered') {
                    tokenCls += 'hover:bg-duo-green/15';
                  } else if (status === 'struggling') {
                    tokenCls +=
                      'bg-duo-red/12 underline decoration-duo-red decoration-wavy underline-offset-4 hover:bg-duo-red/25';
                  } else if (status === 'learning') {
                    tokenCls +=
                      'bg-duo-blue/12 underline decoration-duo-blue/70 underline-offset-4 hover:bg-duo-blue/25';
                  } else {
                    tokenCls +=
                      'hover:bg-duo-yellow/18 hover:underline hover:decoration-dashed hover:underline-offset-4';
                  }

                  return (
                    <span
                      key={tIdx}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        onSelectWord({
                          word: tok.raw,
                          normalized: tok.normalized,
                          sentence: sent.text,
                          existingCard: card,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectWord({
                            word: tok.raw,
                            normalized: tok.normalized,
                            sentence: sent.text,
                            existingCard: card,
                          });
                        }
                      }}
                      className={tokenCls}
                    >
                      {tok.raw}
                    </span>
                  );
                })}
              </React.Fragment>
            ))}
          </p>
        </div>
      ))}
    </div>
  );
}
