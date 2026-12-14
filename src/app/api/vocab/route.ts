import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { parseV1VocabCsv } from '@/lib/csv-import';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import { buildEnrichWordsPrompt } from '@/lib/ai/prompts';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import { resolveClientDate } from '@/types/database';

interface IncomingWordItem {
  word: string;
  meaning?: string;
  ipa_phonetics?: string;
  ipa?: string;
  example?: string;
  exampleTranslation?: string;
  example_translation?: string;
  notes?: string;
  source_module?: string;
  sourceModule?: string;
  grammar_tag?: string;
  grammarTag?: string;
}

interface EnrichedItem {
  word?: string;
  meaning?: string;
  ipa?: string;
  example?: string;
  exampleTranslation?: string;
  notes?: string;
}

export async function GET(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const langParam = searchParams.get('lang');
  const targetLang = resolveActiveTargetLang(langParam || profile.target_lang);

  const { data, error } = await supabase
    .from('vocab_cards')
    .select('*')
    .eq('user_id', user.id)
    .eq('target_lang', targetLang)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    targetLang,
    words: data || [],
  });
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const mode = String(body.mode || 'bulk');
  const requestedLang = String(body.targetLang || profile.target_lang).trim();
  const targetLang = resolveActiveTargetLang(requestedLang);

  // MODE 1: Import CSV from Duo-Review V1 Google Sheets
  if (mode === 'csv') {
    const csvText = String(body.csvText || '');
    if (!csvText.trim()) {
      return NextResponse.json(
        { error: 'File CSV kosong.' },
        { status: 400 }
      );
    }

    try {
      const { rows, skippedCount } = parseV1VocabCsv(csvText);
      if (!rows.length) {
        return NextResponse.json(
          {
            error:
              'Tidak ada baris valid yang ditemukan di CSV (pastikan kolom Word dan Meaning terisi).',
          },
          { status: 400 }
        );
      }

      const payload = rows.map((r) => ({
        user_id: user.id,
        target_lang: targetLang,
        ...r,
      }));

      // Upsert in chunks of 200 to stay well within payload limits
      let imported = 0;
      for (let i = 0; i < payload.length; i += 200) {
        const chunk = payload.slice(i, i + 200);
        const { error: upsertErr } = await supabase
          .from('vocab_cards')
          .upsert(chunk, { onConflict: 'user_id,target_lang,word' });
        if (upsertErr) {
          throw new Error(upsertErr.message);
        }
        imported += chunk.length;
      }

      return NextResponse.json({
        imported,
        skippedCount,
        targetLang,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : 'Gagal memproses file CSV.',
        },
        { status: 400 }
      );
    }
  }

  // MODE 2: AI Enrich + IPA for a single existing card
  if (mode === 'enrich-one') {
    const word = String(body.word || '').trim();
    const meaning = String(body.meaning || '').trim();
    if (!word) {
      return NextResponse.json({ error: 'Kata wajib diisi.' }, { status: 400 });
    }
    if (!hasAnyAiConfigured()) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEYS belum diatur di server.' },
        { status: 503 }
      );
    }

    try {
      const prompt = buildEnrichWordsPrompt(
        [{ word, meaning }],
        targetLang,
        profile.native_lang
      );
      const res = await generateAiJson<{ items?: EnrichedItem[] }>(prompt, {
        tier: 'fast',
      });
      const item = res.items?.[0];
      if (!item) {
        return NextResponse.json(
          { error: 'AI tidak mengembalikan hasil.' },
          { status: 500 }
        );
      }
      return NextResponse.json({ enriched: item });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : 'Gagal memperkaya kata dengan AI.',
        },
        { status: 500 }
      );
    }
  }

  // MODE 3: Bulk / Structured Add Words (ported from V1 VocabService.gs + IPA)
  const unit = String(body.unit || '').trim();
  const defaultSourceModule = String(
    body.source_module || body.sourceModule || 'manual'
  ).trim().slice(0, 40);
  const defaultGrammarTag = String(
    body.grammar_tag || body.grammarTag || ''
  ).trim().slice(0, 64);
  const useAI = body.useAI !== false;

  let items: IncomingWordItem[] = [];
  if (Array.isArray(body.items) && body.items.length > 0) {
    items = (body.items as IncomingWordItem[])
      .map((x) => ({
        word: String(x.word || '').trim(),
        meaning: String(x.meaning || '').trim(),
        ipa_phonetics: String(x.ipa_phonetics || x.ipa || '').trim(),
        example: String(x.example || '').trim(),
        exampleTranslation: String(
          x.exampleTranslation || x.example_translation || ''
        ).trim(),
        notes: String(x.notes || '').trim(),
        source_module: String(
          x.source_module || x.sourceModule || defaultSourceModule
        ).trim().slice(0, 40),
        grammar_tag: String(
          x.grammar_tag || x.grammarTag || defaultGrammarTag
        ).trim().slice(0, 64),
      }))
      .filter((i) => i.word);
  } else {
    items = String(body.text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const parts = l.split(/\t|\s+[-–=]\s+|;|\|/).map((x) => x.trim());
        return {
          word: parts[0] || '',
          meaning: parts[1] || '',
          example: parts[2] || '',
        };
      })
      .filter((i) => i.word);
  }

  if (!items.length) {
    return NextResponse.json(
      { error: 'Belum ada kata yang dimasukkan.' },
      { status: 400 }
    );
  }

  const { data: existingRows } = await supabase
    .from('vocab_cards')
    .select('word')
    .eq('user_id', user.id)
    .eq('target_lang', targetLang);

  const existingSet = new Set(
    (existingRows || []).map((r) => String(r.word).toLowerCase())
  );
  const seen = new Set<string>();
  const skipped: string[] = [];

  items = items.filter((item) => {
    const k = item.word.toLowerCase();
    if (existingSet.has(k) || seen.has(k)) {
      skipped.push(item.word);
      return false;
    }
    seen.add(k);
    return true;
  });

  let aiUsed = false;
  let aiError: string | null = null;

  if (items.length > 0 && useAI && hasAnyAiConfigured()) {
    try {
      for (let i = 0; i < items.length; i += 20) {
        const chunk = items.slice(i, i + 20);
        const prompt = buildEnrichWordsPrompt(
          chunk,
          targetLang,
          profile.native_lang
        );
        const res = await generateAiJson<{ items?: EnrichedItem[] }>(prompt, {
          tier: 'fast',
        });
        const enriched = res.items || [];
        chunk.forEach((it, idx) => {
          const e = enriched[idx];
          if (!e) return;
          if (e.word) it.word = e.word;
          it.meaning = it.meaning || e.meaning || '';
          it.ipa_phonetics = it.ipa_phonetics || e.ipa || '';
          it.example = it.example || e.example || '';
          it.exampleTranslation =
            it.exampleTranslation || e.exampleTranslation || '';
          it.notes = it.notes || e.notes || '';
        });
      }
      aiUsed = true;
    } catch {
      aiError = 'Layanan AI sedang sibuk. Kata disimpan dalam mode cepat.';
    }
  }

  // Re-deduplicate AFTER AI Enrich so mutated words (e.g. Russian transliteration -> Cyrillic)
  // never collide in-batch (21000 error) or overwrite SM-2 progress of existing cards!
  const postSeen = new Set<string>();
  const uniqueItems: IncomingWordItem[] = [];
  for (const item of items) {
    const cleanWord = item.word.trim();
    if (!cleanWord) continue;
    item.word = cleanWord;
    const k = cleanWord.toLowerCase();
    if (existingSet.has(k) || postSeen.has(k)) {
      skipped.push(cleanWord);
      continue;
    }
    postSeen.add(k);
    uniqueItems.push(item);
  }

  const noMeaning = uniqueItems.filter((i) => !i.meaning).map((i) => i.word);
  const valid = uniqueItems.filter((i) => i.meaning);
  const today = resolveClientDate(body.date);

  if (valid.length > 0) {
    const rows = valid.map((i) => ({
      user_id: user.id,
      target_lang: targetLang,
      word: i.word,
      meaning: i.meaning || '',
      ipa_phonetics: i.ipa_phonetics || '',
      example: i.example || '',
      example_translation: i.exampleTranslation || '',
      unit,
      notes: i.notes || '',
      source_module: i.source_module || defaultSourceModule,
      grammar_tag: i.grammar_tag || defaultGrammarTag,
      reps: 0,
      ef: 2.5,
      interval_days: 0,
      due_date: today,
      last_review: null,
      lapses: 0,
      total_reviews: 0,
      correct_count: 0,
    }));

    const { error: insertErr } = await supabase
      .from('vocab_cards')
      .upsert(rows, {
        onConflict: 'user_id,target_lang,word',
        ignoreDuplicates: true,
      });

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    added: valid.length,
    words: valid.map((v) => v.word),
    skipped,
    noMeaning,
    aiUsed,
    aiError,
  });
}

export async function PATCH(request: Request) {
  const { supabase, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const id = String(body.id || '').trim();
  if (!id) {
    return NextResponse.json({ error: 'ID kata wajib diisi.' }, { status: 400 });
  }

  const updates: Record<string, string> = {};
  if (typeof body.word === 'string' && body.word.trim()) {
    updates.word = body.word.trim();
  }
  if (typeof body.meaning === 'string' && body.meaning.trim()) {
    updates.meaning = body.meaning.trim();
  }
  if (typeof body.ipa_phonetics === 'string') {
    updates.ipa_phonetics = body.ipa_phonetics.trim();
  }
  if (typeof body.example === 'string') {
    updates.example = body.example.trim();
  }
  if (typeof body.example_translation === 'string') {
    updates.example_translation = body.example_translation.trim();
  }
  if (typeof body.unit === 'string') {
    updates.unit = body.unit.trim();
  }
  if (typeof body.notes === 'string') {
    updates.notes = body.notes.trim();
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'Tidak ada perubahan yang dikirim.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('vocab_cards')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Kata tersebut sudah ada di daftar kosakatamu.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Invalidate cached review questions whenever word, meaning, or example changes
  if (
    updates.word !== undefined ||
    updates.meaning !== undefined ||
    updates.example !== undefined
  ) {
    await supabase
      .from('question_bank')
      .delete()
      .eq('card_id', id)
      .eq('user_id', user.id);
  }

  return NextResponse.json({ word: data });
}

export async function DELETE(request: Request) {
  const { supabase, user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing word id' }, { status: 400 });
  }

  const { error } = await supabase
    .from('vocab_cards')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
