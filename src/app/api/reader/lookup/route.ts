import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildReaderLookupPrompt } from '@/lib/ai/prompts';
import { resolveActiveTargetLang } from '@/lib/feature-flags';

function normalizeWord(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9'\u0400-\u04ff-]+|[^a-z0-9'\u0400-\u04ff-]+$/gi, '');
}

function buildStemCandidates(normalized: string): string[] {
  const set = new Set<string>([normalized]);
  if (normalized.endsWith('ies') && normalized.length > 4) {
    set.add(`${normalized.slice(0, -3)}y`);
  }
  if (normalized.endsWith('es') && normalized.length > 3) {
    set.add(normalized.slice(0, -2));
  }
  if (
    normalized.endsWith('s') &&
    normalized.length > 3 &&
    !normalized.endsWith('ss')
  ) {
    set.add(normalized.slice(0, -1));
  }
  if (normalized.endsWith('ied') && normalized.length > 4) {
    set.add(`${normalized.slice(0, -3)}y`);
  }
  if (normalized.endsWith('ed') && normalized.length > 4) {
    set.add(normalized.slice(0, -2));
    set.add(normalized.slice(0, -1));
  }
  if (normalized.endsWith('ing') && normalized.length > 5) {
    const stem = normalized.slice(0, -3);
    set.add(stem);
    set.add(`${stem}e`);
    if (stem.length >= 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      set.add(stem.slice(0, -1));
    }
  }
  return Array.from(set);
}

interface AiLookupShape {
  lemma?: string;
  pos?: string;
  ipa?: string;
  meaningId?: string;
  contextualMeaning?: string;
  sentenceTranslation?: string;
  notes?: string;
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    word?: string;
    sentence?: string;
    targetLang?: string;
    forceFresh?: boolean;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const rawWord = String(body.word || '').trim().slice(0, 60);
  const wordNormalized = normalizeWord(rawWord);
  const sentence = String(body.sentence || '').trim().slice(0, 420);
  const targetLang = resolveActiveTargetLang(
    body.targetLang || profile.target_lang
  );
  const forceFresh = Boolean(body.forceFresh);

  if (!wordNormalized) {
    return NextResponse.json(
      { error: 'Kata tidak valid untuk dicari.' },
      { status: 400 }
    );
  }

  // 1. Check lightweight dictionary_cache in Supabase first (exact + stem candidates, 0 AI calls!)
  if (!forceFresh) {
    try {
      const candidates = buildStemCandidates(wordNormalized);
      const { data: cachedRows } = await supabase
        .from('dictionary_cache')
        .select('*')
        .eq('target_lang', targetLang)
        .in('word_normalized', candidates);

      const rows = cachedRows || [];
      const exactHit = rows.find((r) => r.word_normalized === wordNormalized);
      const cached = exactHit || rows[0];

      if (cached && cached.meaning_id) {
        return NextResponse.json({
          result: {
            word: rawWord,
            wordNormalized,
            lemma: String(cached.lemma || rawWord),
            pos: String(cached.pos || ''),
            ipa: String(cached.ipa || ''),
            meaningId: String(cached.meaning_id),
            contextualMeaning: String(cached.sample_context || ''),
            sentenceTranslation: '',
            notes: String(cached.notes || ''),
            cached: true,
          },
        });
      }
    } catch {
      // Table not migrated yet — proceed safely to AI lookup
    }
  }

  // 2. Cache miss (or explicit contextual nuance check) -> call fast Gemini Flash-Lite/Flash tier
  if (!hasAnyAiConfigured()) {
    return NextResponse.json(
      {
        error:
          'Kata belum ada di cache dan GEMINI_API_KEYS belum diatur di server.',
      },
      { status: 503 }
    );
  }

  try {
    const prompt = buildReaderLookupPrompt({
      word: rawWord,
      sentence,
      targetLang,
      nativeLang: profile.native_lang || 'Indonesian',
    });

    const ai = await generateAiJson<AiLookupShape>(prompt, { tier: 'fast' });
    const meaningId = String(ai.meaningId || '').trim();
    if (!meaningId) {
      return NextResponse.json(
        { error: 'AI tidak mengembalikan arti kata.' },
        { status: 500 }
      );
    }

    const lemma = String(ai.lemma || rawWord).trim();
    const lemmaNormalized = normalizeWord(lemma);
    const pos = String(ai.pos || '').trim();
    const ipa = String(ai.ipa || '').trim();
    const contextualMeaning = String(ai.contextualMeaning || '').trim();
    const sentenceTranslation = String(ai.sentenceTranslation || '').trim();
    const notes = String(ai.notes || '').trim();

    // Dual-key cache persist: store both the clicked form AND its base lemma in 1 upsert
    try {
      const cacheRows = [
        {
          target_lang: targetLang,
          word_normalized: wordNormalized,
          lemma,
          pos,
          meaning_id: meaningId,
          ipa,
          sample_context: contextualMeaning,
          notes,
        },
      ];
      if (lemmaNormalized && lemmaNormalized !== wordNormalized) {
        cacheRows.push({
          target_lang: targetLang,
          word_normalized: lemmaNormalized,
          lemma,
          pos,
          meaning_id: meaningId,
          ipa,
          sample_context: contextualMeaning,
          notes,
        });
      }
      await supabase
        .from('dictionary_cache')
        .upsert(cacheRows, {
          onConflict: 'target_lang,word_normalized',
          ignoreDuplicates: true,
        });
    } catch {
      // Ignore cache write errors
    }

    return NextResponse.json({
      result: {
        word: rawWord,
        wordNormalized,
        lemma,
        pos,
        ipa,
        meaningId,
        contextualMeaning,
        sentenceTranslation,
        notes,
        cached: false,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mencari arti kata dengan AI.',
      },
      { status: 503 }
    );
  }
}
