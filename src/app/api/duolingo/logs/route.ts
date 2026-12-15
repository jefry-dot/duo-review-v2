import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import {
  resolveClientDate,
  type DuolingoExtractedWord,
  type DuolingoLog,
  type DuolingoMistake,
  type DuolingoPattern,
  type DuolingoSavedWordRef,
  type DuolingoSourceType,
} from '@/types/database';

const ID_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatDuolingoUnitLabel(ymd: string): string {
  const parts = ymd.split('-').map((n) => Number(n));
  if (parts.length === 3 && parts[1] >= 1 && parts[1] <= 12 && parts[2] >= 1) {
    return `Duolingo · ${parts[2]} ${ID_SHORT_MONTHS[parts[1] - 1]}`;
  }
  return 'Duolingo';
}

function computeStatus(card: {
  interval_days?: number | null;
  total_reviews?: number | null;
}): 'new' | 'learning' | 'mastered' {
  if ((Number(card.total_reviews) || 0) === 0) return 'new';
  if ((Number(card.interval_days) || 0) >= 21) return 'mastered';
  return 'learning';
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(val: string): boolean {
  return UUID_RE.test(val);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMatchingMistake(
  word: string,
  mistakes: DuolingoMistake[]
): DuolingoMistake | undefined {
  const target = word.trim().toLowerCase();
  if (!target || !mistakes.length) return undefined;
  const wordBoundaryRe = new RegExp(`\\b${escapeRegExp(target)}\\b`, 'i');
  return (
    mistakes.find(
      (m) => m.priorityWord.trim().toLowerCase() === target
    ) ||
    mistakes.find(
      (m) =>
        wordBoundaryRe.test(m.priorityWord) || wordBoundaryRe.test(m.correctText)
    )
  );
}

interface SaveLogBody {
  date?: string;
  sourceType?: DuolingoSourceType;
  pageCount?: number;
  summaryTitle?: string;
  activitySummary?: string;
  estimatedLevel?: string;
  topics?: string[];
  patterns?: DuolingoPattern[];
  mistakes?: DuolingoMistake[];
  selectedWords?: DuolingoExtractedWord[];
  resetCardIds?: string[];
  resetWords?: Array<{
    cardId: string;
    word: string;
    meaning: string;
    fromMistake?: boolean;
  }>;
}

export async function GET(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const activeLang = resolveActiveTargetLang(profile.target_lang);
  const { searchParams } = new URL(request.url);
  const logId = String(searchParams.get('id') || '').trim();

  if (logId) {
    if (!isValidUuid(logId)) {
      return NextResponse.json(
        { error: 'Catatan jurnal tidak ditemukan.' },
        { status: 404 }
      );
    }

    const { data: logRow, error: logErr } = await supabase
      .from('duolingo_logs')
      .select('*')
      .eq('id', logId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (logErr) {
      return NextResponse.json({ error: logErr.message }, { status: 500 });
    }
    if (!logRow) {
      return NextResponse.json(
        { error: 'Catatan jurnal tidak ditemukan.' },
        { status: 404 }
      );
    }

    const typedLog = logRow as DuolingoLog;
    const savedWords = Array.isArray(typedLog.saved_words_json)
      ? typedLog.saved_words_json
      : [];

    if (savedWords.length > 0) {
      const { data: vocabRows } = await supabase
        .from('vocab_cards')
        .select('id, word, interval_days, total_reviews')
        .eq('user_id', user.id)
        .eq('target_lang', typedLog.target_lang || activeLang);

      const byId = new Map<
        string,
        { id: string; word: string; interval_days: number; total_reviews: number }
      >();
      const byWord = new Map<
        string,
        { id: string; word: string; interval_days: number; total_reviews: number }
      >();

      for (const v of vocabRows || []) {
        const rec = {
          id: String(v.id),
          word: String(v.word),
          interval_days: Number(v.interval_days) || 0,
          total_reviews: Number(v.total_reviews) || 0,
        };
        byId.set(rec.id, rec);
        byWord.set(rec.word.trim().toLowerCase(), rec);
      }

      const enrichedSaved: DuolingoSavedWordRef[] = savedWords.map((ref) => {
        const matched =
          (ref.cardId ? byId.get(ref.cardId) : undefined) ||
          byWord.get(String(ref.word || '').trim().toLowerCase());
        return {
          ...ref,
          cardId: matched?.id || ref.cardId,
          currentStatus: matched ? computeStatus(matched) : 'new',
        };
      });

      return NextResponse.json({
        log: {
          ...typedLog,
          saved_words_json: enrichedSaved,
        },
      });
    }

    return NextResponse.json({ log: typedLog });
  }

  const limit = Math.min(
    50,
    Math.max(1, Number(searchParams.get('limit')) || 20)
  );

  const { data: logs, error } = await supabase
    .from('duolingo_logs')
    .select('*')
    .eq('user_id', user.id)
    .eq('target_lang', activeLang)
    .order('log_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ logs: (logs || []) as DuolingoLog[] });
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: SaveLogBody = {};
  try {
    body = (await request.json()) as SaveLogBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const activeLang = resolveActiveTargetLang(profile.target_lang);
  const today = resolveClientDate(body.date);
  const unitLabel = formatDuolingoUnitLabel(today);

  const sourceType: DuolingoSourceType =
    body.sourceType === 'pdf' ||
    body.sourceType === 'mixed' ||
    body.sourceType === 'images'
      ? body.sourceType
      : 'images';
  const pageCount = Math.max(1, Math.floor(Number(body.pageCount) || 1));
  const summaryTitle =
    String(body.summaryTitle || '').trim() || 'Latihan Duolingo Hari Ini';
  const activitySummary = String(body.activitySummary || '').trim();
  const estimatedLevel = String(body.estimatedLevel || '').trim();

  const topics = Array.isArray(body.topics)
    ? body.topics.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 6)
    : [];
  const patterns: DuolingoPattern[] = Array.isArray(body.patterns)
    ? body.patterns
        .map((p) => ({
          pattern: String(p?.pattern || '').trim(),
          exampleFromSs: String(p?.exampleFromSs || '').trim(),
          indoNote: String(p?.indoNote || '').trim(),
        }))
        .filter((p) => p.pattern.length > 0)
    : [];
  const mistakes: DuolingoMistake[] = Array.isArray(body.mistakes)
    ? body.mistakes
        .map((m) => ({
          wrongText: String(m?.wrongText || '').trim(),
          correctText: String(m?.correctText || '').trim(),
          reason: String(m?.reason || '').trim(),
          grammarTag: String(m?.grammarTag || '').trim(),
          priorityWord: String(m?.priorityWord || '').trim(),
        }))
        .filter((m) => m.wrongText.length > 0 || m.correctText.length > 0)
    : [];

  // Load existing words to prevent case-variant duplicates (unique constraint is case-sensitive in Postgres)
  const { data: existingRows, error: existingErr } = await supabase
    .from('vocab_cards')
    .select('id, word, meaning')
    .eq('user_id', user.id)
    .eq('target_lang', activeLang);

  if (existingErr) {
    return NextResponse.json({ error: existingErr.message }, { status: 500 });
  }

  const existingByLower = new Map<
    string,
    { id: string; word: string; meaning: string }
  >();
  for (const row of existingRows || []) {
    const key = String(row.word || '').trim().toLowerCase();
    if (key && !existingByLower.has(key)) {
      existingByLower.set(key, {
        id: String(row.id),
        word: String(row.word),
        meaning: String(row.meaning),
      });
    }
  }

  const selectedWords = Array.isArray(body.selectedWords)
    ? body.selectedWords
    : [];
  const rowsToInsert: Array<{
    user_id: string;
    target_lang: string;
    word: string;
    meaning: string;
    ipa_phonetics: string;
    example: string;
    example_translation: string;
    unit: string;
    notes: string;
    source_module: string;
    grammar_tag: string;
    due_date: string;
  }> = [];
  const insertedFromMistakeByLower = new Map<string, boolean>();
  const seenInPayload = new Set<string>();

  for (const w of selectedWords) {
    const cleanWord = String(w?.word || '').trim();
    const cleanMeaning = String(w?.meaning || '').trim();
    if (!cleanWord || !cleanMeaning) continue;

    const lowerKey = cleanWord.toLowerCase();
    if (seenInPayload.has(lowerKey) || existingByLower.has(lowerKey)) {
      continue;
    }
    seenInPayload.add(lowerKey);

    const fromMistake = Boolean(w.fromMistake);
    let finalNotes = String(w.notes || '').trim();
    if (fromMistake) {
      const matched = findMatchingMistake(cleanWord, mistakes);
      if (matched) {
        const trapNote = `[Jebakan SS: "${matched.wrongText}" -> "${matched.correctText}" (${matched.reason})]`;
        finalNotes = finalNotes ? `${finalNotes} ${trapNote}` : trapNote;
      }
    }

    insertedFromMistakeByLower.set(lowerKey, fromMistake);
    rowsToInsert.push({
      user_id: user.id,
      target_lang: activeLang,
      word: cleanWord,
      meaning: cleanMeaning,
      ipa_phonetics: String(w.ipa || '').trim(),
      example: String(w.example || '').trim(),
      example_translation: String(w.exampleTranslation || '').trim(),
      unit: unitLabel,
      notes: finalNotes,
      source_module: 'duolingo_scan',
      grammar_tag: String(w.grammarTag || '').trim(),
      due_date: today,
    });
  }

  const savedNewCards: Array<{ id: string; word: string; meaning: string }> = [];
  if (rowsToInsert.length > 0) {
    const { data: insertedRows, error: insertErr } = await supabase
      .from('vocab_cards')
      .upsert(rowsToInsert, {
        onConflict: 'user_id,target_lang,word',
        ignoreDuplicates: true,
      })
      .select('id, word, meaning');

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    for (const r of insertedRows || []) {
      savedNewCards.push({
        id: String(r.id),
        word: String(r.word),
        meaning: String(r.meaning),
      });
    }
  }

  // Handle resetCardIds & resetWords (existing cards the user opted to review again today)
  const resetFromMistakeById = new Map<string, boolean>();
  const targetResetIds = new Set<string>();

  if (Array.isArray(body.resetCardIds)) {
    for (const id of body.resetCardIds) {
      const cleanId = String(id || '').trim();
      if (isValidUuid(cleanId)) targetResetIds.add(cleanId);
    }
  }
  if (Array.isArray(body.resetWords)) {
    for (const rw of body.resetWords) {
      const cleanId = String(rw?.cardId || '').trim();
      if (isValidUuid(cleanId)) {
        targetResetIds.add(cleanId);
        if (rw.fromMistake) resetFromMistakeById.set(cleanId, true);
      }
    }
  }

  const resetUpdatedCards: Array<{ id: string; word: string; meaning: string }> =
    [];
  if (targetResetIds.size > 0) {
    const { data: resetRows, error: resetErr } = await supabase
      .from('vocab_cards')
      .update({ due_date: today })
      .eq('user_id', user.id)
      .in('id', Array.from(targetResetIds))
      .select('id, word, meaning');

    if (resetErr) {
      console.error('[Duolingo Logs] Reset due_date failed:', resetErr.message);
    } else {
      for (const r of resetRows || []) {
        resetUpdatedCards.push({
          id: String(r.id),
          word: String(r.word),
          meaning: String(r.meaning),
        });
      }
    }
  }

  // Best-effort tracking of recurring mistake grammar tags in error_patterns
  const mistakeTags = mistakes.filter((m) => m.grammarTag.length > 0);
  if (mistakeTags.length > 0) {
    try {
      const uniqueByTag = new Map<string, DuolingoMistake>();
      for (const m of mistakeTags) {
        if (!uniqueByTag.has(m.grammarTag)) {
          uniqueByTag.set(m.grammarTag, m);
        }
      }
      const tagList = Array.from(uniqueByTag.keys());
      const { data: existingTags } = await supabase
        .from('error_patterns')
        .select('id, grammar_tag, mistake_count')
        .eq('user_id', user.id)
        .eq('target_lang', activeLang)
        .in('grammar_tag', tagList);

      const existingTagMap = new Map<string, { id: string; count: number }>();
      for (const row of existingTags || []) {
        existingTagMap.set(String(row.grammar_tag), {
          id: String(row.id),
          count: Number(row.mistake_count) || 0,
        });
      }

      const nowIso = new Date().toISOString();
      const newPatternRows: Array<{
        user_id: string;
        target_lang: string;
        grammar_tag: string;
        source_module: string;
        mistake_count: number;
        last_example: string;
        last_seen_at: string;
      }> = [];
      const updateOps: Array<PromiseLike<unknown>> = [];

      for (const [tag, m] of uniqueByTag.entries()) {
        const sample = `${m.wrongText} -> ${m.correctText}`.slice(0, 240);
        const existing = existingTagMap.get(tag);
        if (existing) {
          updateOps.push(
            supabase
              .from('error_patterns')
              .update({
                mistake_count: existing.count + 1,
                last_example: sample,
                last_seen_at: nowIso,
              })
              .eq('id', existing.id)
              .eq('user_id', user.id)
          );
        } else {
          newPatternRows.push({
            user_id: user.id,
            target_lang: activeLang,
            grammar_tag: tag,
            source_module: 'duolingo_scan',
            mistake_count: 1,
            last_example: sample,
            last_seen_at: nowIso,
          });
        }
      }

      if (newPatternRows.length > 0) {
        updateOps.push(
          supabase
            .from('error_patterns')
            .upsert(newPatternRows, {
              onConflict: 'user_id,target_lang,grammar_tag',
              ignoreDuplicates: true,
            })
        );
      }

      await Promise.allSettled(updateOps);
    } catch {
      // Best-effort only; never block saving the Duolingo log
    }
  }

  // Build deduplicated saved_words_json (new saved cards + reset cards)
  const savedRefsMap = new Map<string, DuolingoSavedWordRef>();
  for (const c of savedNewCards) {
    const key = c.word.trim().toLowerCase();
    savedRefsMap.set(key, {
      cardId: c.id,
      word: c.word,
      meaning: c.meaning,
      fromMistake: insertedFromMistakeByLower.get(key) || false,
    });
  }
  for (const c of resetUpdatedCards) {
    const key = c.word.trim().toLowerCase();
    if (!savedRefsMap.has(key)) {
      savedRefsMap.set(key, {
        cardId: c.id,
        word: c.word,
        meaning: c.meaning,
        fromMistake: resetFromMistakeById.get(c.id) || false,
      });
    }
  }

  const savedWordsJson = Array.from(savedRefsMap.values());
  const savedCardIds = savedWordsJson
    .map((w) => w.cardId)
    .filter((id): id is string => Boolean(id));

  const { data: insertedLog, error: logInsertErr } = await supabase
    .from('duolingo_logs')
    .insert({
      user_id: user.id,
      target_lang: activeLang,
      log_date: today,
      source_type: sourceType,
      page_count: pageCount,
      summary_title: summaryTitle,
      activity_summary: activitySummary,
      estimated_level: estimatedLevel,
      topics_json: topics,
      patterns_json: patterns,
      mistakes_json: mistakes,
      words_saved_count: savedNewCards.length,
      saved_words_json: savedWordsJson,
    })
    .select('*')
    .single();

  if (logInsertErr) {
    return NextResponse.json({ error: logInsertErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    log: insertedLog as DuolingoLog,
    savedCount: savedNewCards.length,
    resetCount: resetUpdatedCards.length,
    savedCardIds,
  });
}

export async function DELETE(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = String(searchParams.get('id') || '').trim();
  if (!id || !isValidUuid(id)) {
    return NextResponse.json(
      { error: 'Parameter id tidak valid.' },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from('duolingo_logs')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
