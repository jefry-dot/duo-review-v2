import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import {
  cleanJsonText,
  generateMultimodalFilesJson,
  type MultimodalInputFile,
} from '@/lib/ai/router';
import { buildDuolingoScanPrompt } from '@/lib/ai/prompts';
import type {
  DuolingoExtractedWord,
  DuolingoMistake,
  DuolingoPattern,
  DuolingoScanResult,
  DuolingoSourceType,
} from '@/types/database';

// Prevent 10s serverless timeout on Vercel when analyzing multiple screenshots or PDFs
export const maxDuration = 60;

const MAX_FILES_PER_REQUEST = 20;
const MAX_TOTAL_BASE64_CHARS = 4_000_000; // ~3.0 MB binary, safely under Vercel's 4.5 MB body cap
const MAX_AUTO_SELECTED_NEW_WORDS = 10;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

interface AnalyzeBody {
  files?: Array<{
    dataBase64?: string;
    mimeType?: string;
  }>;
  precomputedJson?: string;
  precomputedResult?: Partial<DuolingoScanResult>;
  sourceType?: DuolingoSourceType;
  pageCount?: number;
}

interface ExistingCardMini {
  id: string;
  word: string;
  interval_days: number;
  total_reviews: number;
}

function stripBase64Prefix(raw: string): string {
  const trimmed = String(raw || '').trim();
  const idx = trimmed.indexOf(';base64,');
  if (trimmed.startsWith('data:') && idx !== -1) {
    return trimmed.slice(idx + 8).trim();
  }
  return trimmed;
}

function normalizeMime(raw: string): string {
  const base = String(raw || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return base === 'image/jpg' ? 'image/jpeg' : base;
}

function computeCardStatus(card: ExistingCardMini): 'new' | 'learning' | 'mastered' {
  if ((Number(card.total_reviews) || 0) === 0) return 'new';
  if ((Number(card.interval_days) || 0) >= 21) return 'mastered';
  return 'learning';
}

function inferSourceType(
  requested: DuolingoSourceType | undefined,
  files: MultimodalInputFile[]
): DuolingoSourceType {
  if (requested === 'images' || requested === 'pdf' || requested === 'mixed') {
    return requested;
  }
  let hasPdf = false;
  let hasImage = false;
  for (const f of files) {
    if (f.mimeType === 'application/pdf') hasPdf = true;
    else hasImage = true;
  }
  if (hasPdf && hasImage) return 'mixed';
  if (hasPdf) return 'pdf';
  return 'images';
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: AnalyzeBody = {};
  try {
    body = (await request.json()) as AnalyzeBody;
  } catch {
    return NextResponse.json(
      { error: 'Format data kiriman tidak valid.' },
      { status: 400 }
    );
  }

  const hasPrecomputed =
    typeof body.precomputedJson === 'string' ||
    (body.precomputedResult && typeof body.precomputedResult === 'object');

  const preparedFiles: MultimodalInputFile[] = [];
  let precomputedParsed: Partial<DuolingoScanResult> | null = null;

  if (hasPrecomputed) {
    if (typeof body.precomputedJson === 'string') {
      const cleaned = cleanJsonText(body.precomputedJson);
      if (!cleaned) {
        return NextResponse.json(
          { error: 'Teks JSON masih kosong.' },
          { status: 400 }
        );
      }
      try {
        const parsed = JSON.parse(cleaned) as Partial<DuolingoScanResult>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return NextResponse.json(
            { error: 'Format JSON harus berupa objek {...}, bukan daftar atau teks biasa.' },
            { status: 400 }
          );
        }
        precomputedParsed = parsed;
      } catch {
        return NextResponse.json(
          {
            error:
              'Format JSON kurang valid (cek kurung kurawal atau tanda kutip yang terpotong saat copy-paste).',
          },
          { status: 400 }
        );
      }
    } else if (
      body.precomputedResult &&
      typeof body.precomputedResult === 'object' &&
      !Array.isArray(body.precomputedResult)
    ) {
      precomputedParsed = body.precomputedResult;
    } else {
      return NextResponse.json(
        { error: 'Format JSON tidak valid.' },
        { status: 400 }
      );
    }
  } else {
    const rawFiles = Array.isArray(body.files) ? body.files : [];
    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: 'Pilih minimal 1 gambar screenshot atau 1 file PDF Duolingo.' },
        { status: 400 }
      );
    }

    if (rawFiles.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json(
        { error: `Maksimal ${MAX_FILES_PER_REQUEST} file dalam satu kiriman.` },
        { status: 400 }
      );
    }

    let totalBase64Chars = 0;

    for (const item of rawFiles) {
      const mime = normalizeMime(String(item?.mimeType || ''));
      if (!ALLOWED_MIME_TYPES.has(mime)) {
        return NextResponse.json(
          {
            error: `Format file tidak didukung (${mime || 'kosong'}). Gunakan gambar JPG/PNG/WebP/HEIC atau PDF.`,
          },
          { status: 400 }
        );
      }

      const cleanBase64 = stripBase64Prefix(String(item?.dataBase64 || ''));
      if (!cleanBase64) {
        return NextResponse.json(
          { error: 'Ada file yang kosong atau gagal dibaca.' },
          { status: 400 }
        );
      }

      totalBase64Chars += cleanBase64.length;
      preparedFiles.push({ dataBase64: cleanBase64, mimeType: mime });
    }

    if (totalBase64Chars > MAX_TOTAL_BASE64_CHARS) {
      return NextResponse.json(
        {
          error:
            'Ukuran file terlalu besar dalam 1 kiriman. Coba kirim lebih sedikit gambar atau biarkan PDF dibagi otomatis.',
        },
        { status: 413 }
      );
    }
  }

  const activeLang = resolveActiveTargetLang(profile.target_lang);
  const sourceType = inferSourceType(
    body.sourceType || precomputedParsed?.sourceType,
    preparedFiles
  );
  const pageCount = Math.max(
    1,
    preparedFiles.length,
    Math.floor(
      Number(body.pageCount ?? precomputedParsed?.pageCount) ||
        preparedFiles.length ||
        1
    )
  );

  // Query newest-first so existingWords.slice(0, 80) in prompt truly uses the 80 most recent words
  const { data: existingRows, error: vocabErr } = await supabase
    .from('vocab_cards')
    .select('id, word, interval_days, total_reviews')
    .eq('user_id', user.id)
    .eq('target_lang', activeLang)
    .order('created_at', { ascending: false });

  if (vocabErr) {
    return NextResponse.json({ error: vocabErr.message }, { status: 500 });
  }

  const existingCards = (existingRows || []) as ExistingCardMini[];
  const existingMap = new Map<string, ExistingCardMini>();
  for (const card of existingCards) {
    const key = String(card.word || '').trim().toLowerCase();
    if (key && !existingMap.has(key)) {
      existingMap.set(key, card);
    }
  }

  let rawResult: Partial<DuolingoScanResult>;
  if (precomputedParsed) {
    rawResult = precomputedParsed;
  } else {
    const prompt = buildDuolingoScanPrompt({
      targetLang: activeLang,
      nativeLang: profile.native_lang || 'Indonesian',
      cefrLevel: profile.cefr_level || 'B1',
      existingWords: existingCards.map((c) => c.word),
      pageCount,
    });

    try {
      const parsed = await generateMultimodalFilesJson<Partial<DuolingoScanResult>>(
        prompt,
        preparedFiles
      );
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Respons AI tidak berbentuk objek JSON.');
      }
      rawResult = parsed;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menganalisis screenshot/PDF saat ini.';
      return NextResponse.json({ error: msg }, { status: 503 });
    }
  }

  const topics = Array.isArray(rawResult.topics)
    ? Array.from(
        new Set(
          rawResult.topics
            .map((t) => String(t || '').trim())
            .filter(Boolean)
        )
      ).slice(0, 4)
    : [];

  const patterns: DuolingoPattern[] = Array.isArray(rawResult.patterns)
    ? rawResult.patterns
        .map((p) => ({
          pattern: String(p?.pattern || '').trim(),
          exampleFromSs: String(p?.exampleFromSs || '').trim(),
          indoNote: String(p?.indoNote || '').trim(),
        }))
        .filter((p) => p.pattern.length > 0)
        .slice(0, 4)
    : [];

  const mistakesDetected: DuolingoMistake[] = Array.isArray(
    rawResult.mistakesDetected
  )
    ? rawResult.mistakesDetected
        .map((m) => ({
          wrongText: String(m?.wrongText || '').trim(),
          correctText: String(m?.correctText || '').trim(),
          reason: String(m?.reason || '').trim(),
          grammarTag: String(m?.grammarTag || '').trim(),
          priorityWord: String(m?.priorityWord || '').trim(),
        }))
        .filter((m) => m.wrongText.length > 0 || m.correctText.length > 0)
        .slice(0, 8)
    : [];

  // Deduplicate extracted words by lowercase, preferring fromMistake: true
  const dedupWordMap = new Map<string, DuolingoExtractedWord>();
  const rawWords = Array.isArray(rawResult.words) ? rawResult.words : [];

  for (const w of rawWords) {
    const cleanWord = String(w?.word || '').trim();
    const cleanMeaning = String(w?.meaning || '').trim();
    if (!cleanWord || !cleanMeaning) continue;

    const key = cleanWord.toLowerCase();
    const candidate: DuolingoExtractedWord = {
      word: cleanWord,
      meaning: cleanMeaning,
      ipa: String(w?.ipa || '').trim(),
      example: String(w?.example || '').trim(),
      exampleTranslation: String(w?.exampleTranslation || '').trim(),
      grammarTag: String(w?.grammarTag || '').trim(),
      notes: String(w?.notes || '').trim(),
      fromMistake: Boolean(w?.fromMistake),
      autoSelected: Boolean(w?.autoSelected),
    };

    const prev = dedupWordMap.get(key);
    if (!prev || (!prev.fromMistake && candidate.fromMistake)) {
      dedupWordMap.set(key, candidate);
    }
  }

  // Enrich with existing DB status and enforce max 10 autoSelected new words (mistakes first)
  const enrichedWords = Array.from(dedupWordMap.values()).map((w) => {
    const existing = existingMap.get(w.word.toLowerCase());
    if (existing) {
      return {
        ...w,
        alreadyExists: true,
        existingCardId: existing.id,
        existingStatus: computeCardStatus(existing),
        autoSelected: false,
      };
    }
    return {
      ...w,
      alreadyExists: false,
    };
  });

  // Sort so mistake words appear first, then autoSelected new words, then optional, then existing
  enrichedWords.sort((a, b) => {
    const rank = (x: DuolingoExtractedWord) => {
      if (!x.alreadyExists && x.fromMistake) return 0;
      if (!x.alreadyExists && x.autoSelected) return 1;
      if (!x.alreadyExists) return 2;
      if (x.fromMistake) return 3;
      return 4;
    };
    return rank(a) - rank(b);
  });

  let autoSelectedCount = 0;
  const finalWords = enrichedWords.map((w) => {
    if (w.alreadyExists) return { ...w, autoSelected: false };
    if (w.fromMistake || w.autoSelected) {
      if (autoSelectedCount < MAX_AUTO_SELECTED_NEW_WORDS) {
        autoSelectedCount += 1;
        return { ...w, autoSelected: true };
      }
    }
    return { ...w, autoSelected: false };
  });

  const isEmptyMaterial =
    Boolean(rawResult.isEmptyMaterial) ||
    (finalWords.length === 0 &&
      mistakesDetected.length === 0 &&
      patterns.length === 0 &&
      !String(rawResult.summaryTitle || '').trim());

  const response: DuolingoScanResult = {
    isEmptyMaterial,
    emptyReason: isEmptyMaterial
      ? String(rawResult.emptyReason || '').trim() ||
        'Layar yang dikirim belum berisi soal atau kosakata Bahasa Inggris (misalnya layar XP/Streak).'
      : '',
    summaryTitle: isEmptyMaterial
      ? ''
      : String(rawResult.summaryTitle || '').trim() || 'Latihan Duolingo Hari Ini',
    activitySummary: isEmptyMaterial
      ? ''
      : String(rawResult.activitySummary || '').trim() ||
        'Rekap kosakata dan pola kalimat dari sesi Duolingo terakhirmu.',
    estimatedLevel: String(rawResult.estimatedLevel || '').trim(),
    topics,
    patterns,
    mistakesDetected,
    words: isEmptyMaterial ? [] : finalWords,
    sourceType,
    pageCount,
  };

  return NextResponse.json(response);
}
