'use client';

import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useToast } from '@/components/providers/ToastProvider';
import type { VocabCard } from '@/types/database';

interface VocabEditModalProps {
  card: VocabCard | null;
  targetLang: string;
  onClose: () => void;
  onSaved: (updated: VocabCard) => void;
}

export function VocabEditModal({
  card,
  targetLang,
  onClose,
  onSaved,
}: VocabEditModalProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<VocabCard | null>(card);
  const [saving, setSaving] = useState(false);
  const [enriching, setEnriching] = useState(false);

  if (!card || !draft) return null;

  const handleEnrich = async () => {
    setEnriching(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'enrich-one',
          targetLang,
          word: draft.word,
          meaning: draft.meaning,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.enriched) {
        toast(data.error || 'Gagal melengkapi dengan AI.');
        return;
      }
      const e = data.enriched;
      setDraft({
        ...draft,
        word: e.word || draft.word,
        meaning: e.meaning || draft.meaning,
        ipa_phonetics: e.ipa || draft.ipa_phonetics,
        example: e.example || draft.example,
        example_translation: e.exampleTranslation || draft.example_translation,
        notes: e.notes || draft.notes,
      });
      toast('Kartu diperkaya AI ✨');
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setEnriching(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: draft.id,
          word: draft.word,
          meaning: draft.meaning,
          ipa_phonetics: draft.ipa_phonetics,
          example: draft.example,
          example_translation: draft.example_translation,
          unit: draft.unit,
          notes: draft.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan perubahan.');
        return;
      }
      onSaved(data.word as VocabCard);
      toast('Perubahan kosakata disimpan ✅');
      onClose();
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#080e12]/80 p-4 backdrop-blur-xs">
      <form
        onSubmit={handleSave}
        className="duo-card max-h-[90dvh] w-full max-w-lg overflow-y-auto p-5 sm:p-6 space-y-3 animate-fade-in"
      >
        <div className="flex items-center justify-between border-b border-duo-line pb-3">
          <h2 className="text-base font-black text-duo-text">
            ✏️ Edit Kartu Kosakata
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-duo-muted hover:text-duo-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
              Kata ({targetLang})
            </label>
            <input
              type="text"
              required
              value={draft.word}
              onChange={(e) => setDraft({ ...draft, word: e.target.value })}
              className="duo-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
              Fonetik IPA
            </label>
            <input
              type="text"
              value={draft.ipa_phonetics}
              onChange={(e) =>
                setDraft({ ...draft, ipa_phonetics: e.target.value })
              }
              className="duo-input font-mono text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
            Arti (Bahasa Indonesia)
          </label>
          <input
            type="text"
            required
            value={draft.meaning}
            onChange={(e) => setDraft({ ...draft, meaning: e.target.value })}
            className="duo-input"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
            Contoh Kalimat
          </label>
          <input
            type="text"
            value={draft.example}
            onChange={(e) => setDraft({ ...draft, example: e.target.value })}
            className="duo-input"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
            Terjemahan Contoh
          </label>
          <input
            type="text"
            value={draft.example_translation}
            onChange={(e) =>
              setDraft({ ...draft, example_translation: e.target.value })
            }
            className="duo-input"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
              Unit / Topik
            </label>
            <input
              type="text"
              value={draft.unit}
              onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
              className="duo-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-extrabold text-duo-muted uppercase">
              Catatan / Sinonim
            </label>
            <input
              type="text"
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              className="duo-input"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={enriching}
            onClick={() => void handleEnrich()}
            className="duo-btn duo-btn-blue text-xs"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {enriching ? 'Melengkapi...' : 'AI Enrich + IPA'}
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="duo-btn duo-btn-ghost text-xs"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="duo-btn duo-btn-primary text-xs"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
