'use client';

import React, { useState } from 'react';
import { Keyboard, Puzzle } from 'lucide-react';
import { speakBrowser } from '@/lib/audio-fx';

interface WordBankTrayProps {
  tokens: string[];
  targetLang: string;
  disabled: boolean;
  submitting: boolean;
  onSubmit: (answer: string) => void;
}

interface IndexedToken {
  id: string;
  text: string;
}

export function WordBankTray({
  tokens,
  targetLang,
  disabled,
  submitting,
  onSubmit,
}: WordBankTrayProps) {
  const indexed: IndexedToken[] = tokens.map((text, idx) => ({
    id: `tok-${idx}`,
    text,
  }));

  const [trayIds, setTrayIds] = useState<string[]>([]);
  const [typedMode, setTypedMode] = useState(false);
  const [typedValue, setTypedValue] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const usedSet = new Set(trayIds);
  const trayTokens = trayIds
    .map((id) => indexed.find((t) => t.id === id))
    .filter((t): t is IndexedToken => Boolean(t));

  const addToken = (tok: IndexedToken) => {
    if (disabled || usedSet.has(tok.id)) return;
    setTrayIds((prev) => [...prev, tok.id]);
    speakBrowser(tok.text, targetLang);
  };

  const removeToken = (id: string) => {
    if (disabled) return;
    setTrayIds((prev) => prev.filter((x) => x !== id));
  };

  const toggleMode = () => {
    if (disabled) return;
    if (!typedMode && trayTokens.length > 0 && !typedValue.trim()) {
      setTypedValue(trayTokens.map((t) => t.text).join(' '));
    }
    setTypedMode((v) => !v);
  };

  const currentAnswer = typedMode
    ? typedValue.trim()
    : trayTokens.map((t) => t.text).join(' ');

  return (
    <div className="mt-4 space-y-3">
      {!typedMode ? (
        <>
          {/* Answer Tray */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const id = e.dataTransfer.getData('text/plain');
              const tok = indexed.find((t) => t.id === id);
              if (tok) addToken(tok);
            }}
            className={`flex min-h-[68px] flex-wrap items-center gap-2 rounded-2xl border-2 border-dashed p-3 transition ${
              dragOver
                ? 'border-duo-blue bg-duo-blue/10'
                : 'border-duo-line bg-duo-bg/65'
            }`}
          >
            {trayTokens.length === 0 ? (
              <span className="w-full text-center text-sm font-semibold text-duo-muted select-none">
                Sentuh atau tarik balok kata di bawah untuk menyusun kalimat
              </span>
            ) : (
              trayTokens.map((tok) => (
                <button
                  key={tok.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => removeToken(tok.id)}
                  className="word-tile word-tile-tray"
                >
                  {tok.text}
                </button>
              ))
            )}
          </div>

          {/* Pool of Word Tiles */}
          <div className="flex min-h-[54px] flex-wrap justify-center gap-2 py-2">
            {indexed.map((tok) => {
              const used = usedSet.has(tok.id);
              return (
                <button
                  key={tok.id}
                  type="button"
                  draggable={!disabled && !used}
                  disabled={disabled || used}
                  onClick={() => addToken(tok)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', tok.id);
                  }}
                  className={`word-tile ${used ? 'word-tile-used' : ''}`}
                >
                  {tok.text}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div>
          <textarea
            rows={2}
            disabled={disabled}
            value={typedValue}
            onChange={(e) => setTypedValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (currentAnswer && !disabled && !submitting) {
                  onSubmit(currentAnswer);
                }
              }
            }}
            placeholder="Ketik kalimat terjemahan..."
            className="duo-input min-h-[76px]"
            autoFocus
          />
        </div>
      )}

      {!disabled && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={toggleMode}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold text-duo-blue transition hover:bg-duo-blue/12"
          >
            {typedMode ? (
              <>
                <Puzzle className="h-4 w-4" />
                Gunakan balok kata
              </>
            ) : (
              <>
                <Keyboard className="h-4 w-4" />
                Gunakan keyboard
              </>
            )}
          </button>
        </div>
      )}

      {!disabled && (
        <button
          type="button"
          disabled={!currentAnswer || submitting}
          onClick={() => onSubmit(currentAnswer)}
          className="duo-btn duo-btn-primary w-full"
        >
          {submitting ? 'Memeriksa jawaban...' : 'Periksa Jawaban'}
        </button>
      )}
    </div>
  );
}
