import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import { generateAiJson, hasAnyAiConfigured } from '@/lib/ai/router';
import {
  buildIndoToEnglishTranslatePrompt,
  buildInteractiveDialogPrompt,
} from '@/lib/ai/prompts';
import type {
  TranslateAssistantReply,
  TranslateChatMessage,
  TranslateDialogReply,
  TranslateKeyPhrase,
  TranslateThreadMode,
  TranslateThreadSummary,
  TranslateVariation,
} from '@/types/database';

export const maxDuration = 30;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawCoachRow {
  id: string;
  target_lang: string;
  role: string;
  content_json: Record<string, unknown>;
  created_at: string;
}

function normalizeMode(raw: unknown): TranslateThreadMode {
  return raw === 'dialog' ? 'dialog' : 'translate';
}

function isValidThreadId(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  return raw === 'legacy' || UUID_RE.test(raw);
}

function getScopeLangForThread(
  activeLang: string,
  mode: TranslateThreadMode,
  threadId: string
): string {
  if (threadId === 'legacy') return `${activeLang}::translate`;
  return `${activeLang}::${mode}::${threadId}`;
}

function parseThreadScope(
  activeLang: string,
  targetLang: string
): { id: string; mode: TranslateThreadMode } | null {
  const translateBase = `${activeLang}::translate`;
  const dialogBase = `${activeLang}::dialog`;

  if (targetLang === translateBase) {
    return { id: 'legacy', mode: 'translate' };
  }
  if (targetLang.startsWith(`${translateBase}::`)) {
    const id = targetLang.slice(translateBase.length + 2).trim();
    return id ? { id, mode: 'translate' } : null;
  }
  if (targetLang.startsWith(`${dialogBase}::`)) {
    const id = targetLang.slice(dialogBase.length + 2).trim();
    return id ? { id, mode: 'dialog' } : null;
  }
  return null;
}

function buildThreadTitle(firstUserText: string): string {
  const cleaned = firstUserText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Percakapan Tanpa Judul';
  if (cleaned.length <= 46) return cleaned;
  return `${cleaned.slice(0, 45).trimEnd()}…`;
}

function mapRowToMessage(row: {
  id: string;
  role: string;
  content_json: Record<string, unknown>;
  created_at: string;
}): TranslateChatMessage {
  const payload = row.content_json || {};
  if (row.role === 'user') {
    return {
      id: String(row.id),
      role: 'user',
      text: String(payload.text || ''),
      created_at: String(row.created_at),
    };
  }
  return {
    id: String(row.id),
    role: 'assistant',
    reply: payload as unknown as TranslateAssistantReply,
    created_at: String(row.created_at),
  };
}

export async function GET(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawThreadId = searchParams.get('threadId')?.trim() || '';
  const requestedThreadId = isValidThreadId(rawThreadId) ? rawThreadId : null;
  const rawMode = searchParams.get('mode')?.trim() || '';
  const requestedMode: TranslateThreadMode | null =
    rawMode === 'dialog' || rawMode === 'translate' ? rawMode : null;

  const activeLang = resolveActiveTargetLang(profile.target_lang);
  const translatePrefix = `${activeLang}::translate%`;
  const dialogPrefix = `${activeLang}::dialog%`;

  // Fetch recent translate + dialog rows across all threads (0 new DB tables)
  const { data, error } = await supabase
    .from('coach_messages')
    .select('id, target_lang, role, content_json, created_at')
    .eq('user_id', user.id)
    .or(`target_lang.like.${translatePrefix},target_lang.like.${dialogPrefix}`)
    .order('created_at', { ascending: false })
    .limit(700);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const sortRowsChronologically = (rows: RawCoachRow[]): RawCoachRow[] =>
    [...rows].sort((a, b) => {
      const cmp = a.created_at.localeCompare(b.created_at);
      if (cmp !== 0) return cmp;
      const rankA = a.role === 'user' ? 0 : 1;
      const rankB = b.role === 'user' ? 0 : 1;
      return rankA - rankB;
    });

  const rowsAsc = sortRowsChronologically((data || []) as RawCoachRow[]);

  const grouped = new Map<
    string,
    {
      id: string;
      mode: TranslateThreadMode;
      rows: RawCoachRow[];
      firstUserText: string;
      updatedAt: string;
      promptCount: number;
    }
  >();

  for (const row of rowsAsc) {
    const parsed = parseThreadScope(activeLang, row.target_lang);
    if (!parsed) continue;

    let entry = grouped.get(parsed.id);
    if (!entry) {
      entry = {
        id: parsed.id,
        mode: parsed.mode,
        rows: [],
        firstUserText: '',
        updatedAt: row.created_at,
        promptCount: 0,
      };
      grouped.set(parsed.id, entry);
    }

    entry.rows.push(row);
    entry.updatedAt = row.created_at;
    if (row.role === 'user') {
      entry.promptCount += 1;
      if (!entry.firstUserText) {
        entry.firstUserText = String(row.content_json?.text || '').trim();
      }
    }
  }

  const threads: TranslateThreadSummary[] = Array.from(grouped.values())
    .map((g) => ({
      id: g.id,
      mode: g.mode,
      title: buildThreadTitle(g.firstUserText),
      updatedAt: g.updatedAt,
      promptCount: g.promptCount || Math.ceil(g.rows.length / 2),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const activeThreadId =
    requestedThreadId ?? (threads.length > 0 ? threads[0].id : null);

  let activeMode: TranslateThreadMode = 'translate';
  let activeRows: RawCoachRow[] = [];

  if (activeThreadId) {
    const fromWindow = grouped.get(activeThreadId);
    if (fromWindow && fromWindow.rows.length > 0) {
      activeMode = fromWindow.mode;
      activeRows = fromWindow.rows.slice(-80);
    } else if (requestedThreadId) {
      // Fallback direct query for older threads outside the 700-row window
      const modeCandidates: TranslateThreadMode[] = requestedMode
        ? [requestedMode]
        : ['dialog', 'translate'];
      for (const candidate of modeCandidates) {
        const scopeLang = getScopeLangForThread(
          activeLang,
          candidate,
          requestedThreadId
        );
        const { data: specificRows } = await supabase
          .from('coach_messages')
          .select('id, target_lang, role, content_json, created_at')
          .eq('user_id', user.id)
          .eq('target_lang', scopeLang)
          .order('created_at', { ascending: false })
          .limit(80);
        if (specificRows && specificRows.length > 0) {
          activeMode = candidate;
          activeRows = sortRowsChronologically(specificRows as RawCoachRow[]);
          break;
        }
      }
    }
  }

  const messages = activeRows.map((row) => mapRowToMessage(row));

  return NextResponse.json({
    threads,
    activeThreadId,
    activeMode,
    messages,
  });
}

export async function POST(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    text?: string;
    threadId?: string | null;
    mode?: TranslateThreadMode;
  } = {};
  try {
    body = (await request.json()) as {
      text?: string;
      threadId?: string | null;
      mode?: TranslateThreadMode;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const text = String(body.text || '').trim();
  if (!text) {
    return NextResponse.json(
      { error: 'Ketik kata atau kalimat terlebih dahulu.' },
      { status: 400 }
    );
  }
  if (text.length > 500) {
    return NextResponse.json(
      { error: 'Maksimal 500 karakter per pesan ya.' },
      { status: 400 }
    );
  }
  if (!hasAnyAiConfigured()) {
    return NextResponse.json(
      { error: 'Layanan AI belum dikonfigurasi.' },
      { status: 503 }
    );
  }

  const activeLang = resolveActiveTargetLang(profile.target_lang);
  const incomingThreadId =
    typeof body.threadId === 'string' ? body.threadId.trim() : '';
  const hasExistingThread = isValidThreadId(incomingThreadId);
  const resolvedThreadId = hasExistingThread
    ? incomingThreadId
    : crypto.randomUUID();
  const mode: TranslateThreadMode =
    resolvedThreadId === 'legacy' ? 'translate' : normalizeMode(body.mode);
  const scopeLang = getScopeLangForThread(activeLang, mode, resolvedThreadId);

  // Build prompt (dialog mode loads prior turns so AI continues the exact conversation)
  let prompt: string;
  if (mode === 'dialog') {
    const history: Array<{ userEnglish: string; partnerEnglish: string }> = [];
    if (hasExistingThread) {
      const { data: prevRows } = await supabase
        .from('coach_messages')
        .select('role, content_json')
        .eq('user_id', user.id)
        .eq('target_lang', scopeLang)
        .eq('role', 'assistant')
        .order('created_at', { ascending: false })
        .limit(8);

      const orderedPrev = (prevRows || []).reverse();
      for (const row of orderedPrev) {
        const r = (row.content_json || {}) as Partial<TranslateAssistantReply>;
        const userEng = String(r.selectedEnglish || r.naturalEnglish || '').trim();
        const partnerEng = String(r.partnerReply?.english || '').trim();
        if (userEng || partnerEng) {
          history.push({ userEnglish: userEng, partnerEnglish: partnerEng });
        }
      }
    }

    prompt = buildInteractiveDialogPrompt({
      text,
      history,
      targetLang: activeLang,
      nativeLang: profile.native_lang || 'Indonesian',
      cefrLevel: profile.cefr_level || 'B1',
    });
  } else {
    prompt = buildIndoToEnglishTranslatePrompt({
      text,
      targetLang: activeLang,
      nativeLang: profile.native_lang || 'Indonesian',
      cefrLevel: profile.cefr_level || 'B1',
    });
  }

  let raw: Partial<TranslateAssistantReply>;
  try {
    const parsed = await generateAiJson<Partial<TranslateAssistantReply>>(
      prompt,
      { tier: 'fast' }
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Respons AI tidak valid.');
    }
    raw = parsed;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memproses pesan saat ini. Coba lagi sebentar ya.',
      },
      { status: 503 }
    );
  }

  const naturalEnglish = String(raw.naturalEnglish || '').trim();
  if (!naturalEnglish) {
    return NextResponse.json(
      { error: 'AI belum menghasilkan jawaban. Coba kirim ulang ya.' },
      { status: 503 }
    );
  }

  const variations: TranslateVariation[] = Array.isArray(raw.variations)
    ? raw.variations
        .map((v) => ({
          style: String(v?.style || 'Variasi lain').trim(),
          english: String(v?.english || '').trim(),
          indonesian: String(v?.indonesian || '').trim(),
        }))
        .filter(
          (v) =>
            v.english.length > 0 &&
            v.english.toLowerCase() !== naturalEnglish.toLowerCase()
        )
        .slice(0, 3)
    : [];

  const keyPhrases: TranslateKeyPhrase[] = Array.isArray(raw.keyPhrases)
    ? raw.keyPhrases
        .map((k) => ({
          phrase: String(k?.phrase || '').trim(),
          meaning: String(k?.meaning || '').trim(),
          ipa: String(k?.ipa || '').trim(),
        }))
        .filter((k) => k.phrase.length > 0 && k.meaning.length > 0)
        .slice(0, 3)
    : [];

  let partnerReply: TranslateDialogReply | undefined;
  if (mode === 'dialog' && raw.partnerReply) {
    const pEn = String(raw.partnerReply.english || '').trim();
    const pId = String(raw.partnerReply.indonesian || '').trim();
    if (pEn) {
      partnerReply = { english: pEn, indonesian: pId };
    }
  }

  const inputMode: 'indo_to_en' | 'en_polish' =
    raw.inputMode === 'en_polish' ? 'en_polish' : 'indo_to_en';

  const rawCorrectionTip =
    inputMode === 'en_polish' && typeof raw.correctionTip === 'string'
      ? raw.correctionTip.trim()
      : '';

  const cleanReply: TranslateAssistantReply = {
    mode,
    inputMode,
    naturalEnglish,
    indonesianMeaning: String(raw.indonesianMeaning || '').trim() || text,
    ipa: String(raw.ipa || '').trim(),
    shortNote: String(raw.shortNote || '').trim(),
    grammarTag: String(raw.grammarTag || 'Daily Expression').trim(),
    variations,
    keyPhrases,
    ...(mode === 'dialog'
      ? {
          selectedEnglish: naturalEnglish,
          correctionTip: rawCorrectionTip,
          partnerReply,
          isClosing: Boolean(raw.isClosing),
        }
      : {}),
  };

  // Explicit +20ms offset guarantees user bubble always sorts strictly before assistant reply
  const baseMs = Date.now();
  const userCreatedAt = new Date(baseMs).toISOString();
  const assistantCreatedAt = new Date(baseMs + 20).toISOString();

  const { data: insertedRows, error: saveErr } = await supabase
    .from('coach_messages')
    .insert([
      {
        user_id: user.id,
        target_lang: scopeLang,
        role: 'user',
        content_json: { text },
        created_at: userCreatedAt,
      },
      {
        user_id: user.id,
        target_lang: scopeLang,
        role: 'assistant',
        content_json: cleanReply,
        created_at: assistantCreatedAt,
      },
    ])
    .select('id, role, content_json, created_at');

  if (saveErr) {
    console.error('[Translate API] Persist failed:', saveErr.message);
  }

  const nowIso = new Date().toISOString();
  const savedUserRow = insertedRows?.find((r) => r.role === 'user');
  const savedAssistantRow = insertedRows?.find((r) => r.role === 'assistant');

  const userMessage: TranslateChatMessage = savedUserRow
    ? mapRowToMessage(
        savedUserRow as {
          id: string;
          role: string;
          content_json: Record<string, unknown>;
          created_at: string;
        }
      )
    : {
        id: `u-${Date.now()}`,
        role: 'user',
        text,
        created_at: nowIso,
      };

  const assistantMessage: TranslateChatMessage = savedAssistantRow
    ? mapRowToMessage(
        savedAssistantRow as {
          id: string;
          role: string;
          content_json: Record<string, unknown>;
          created_at: string;
        }
      )
    : {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        reply: cleanReply,
        created_at: nowIso,
      };

  return NextResponse.json({
    threadId: resolvedThreadId,
    mode,
    threadTitle: buildThreadTitle(text),
    updatedAt: assistantMessage.created_at || nowIso,
    userMessage,
    assistantMessage,
  });
}

export async function PATCH(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { messageId?: string; selectedEnglish?: string } = {};
  try {
    body = (await request.json()) as {
      messageId?: string;
      selectedEnglish?: string;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const messageId = String(body.messageId || '').trim();
  const selectedEnglish = String(body.selectedEnglish || '').trim();
  if (!UUID_RE.test(messageId) || !selectedEnglish || selectedEnglish.length > 600) {
    return NextResponse.json(
      { error: 'Data pilihan kalimat tidak valid.' },
      { status: 400 }
    );
  }

  const activeLang = resolveActiveTargetLang(profile.target_lang);

  const { data: existing, error: fetchErr } = await supabase
    .from('coach_messages')
    .select('id, target_lang, content_json')
    .eq('id', messageId)
    .eq('user_id', user.id)
    .eq('role', 'assistant')
    .maybeSingle();

  if (
    fetchErr ||
    !existing ||
    !parseThreadScope(activeLang, String(existing.target_lang || ''))
  ) {
    return NextResponse.json(
      { error: 'Pesan tidak ditemukan.' },
      { status: 404 }
    );
  }

  const updatedJson = {
    ...((existing.content_json as Record<string, unknown>) || {}),
    selectedEnglish,
  };

  const { error: updateErr } = await supabase
    .from('coach_messages')
    .update({ content_json: updatedJson })
    .eq('id', messageId)
    .eq('user_id', user.id);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, messageId, selectedEnglish });
}

export async function DELETE(request: Request) {
  const { supabase, user, profile, isConfigured } =
    await getAuthenticatedContext();
  if (!isConfigured || !user || !profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawThreadId = searchParams.get('threadId')?.trim() || '';
  const rawMode = searchParams.get('mode')?.trim() || '';
  const activeLang = resolveActiveTargetLang(profile.target_lang);

  if (rawThreadId) {
    if (!isValidThreadId(rawThreadId)) {
      return NextResponse.json(
        { error: 'ID percakapan tidak valid.' },
        { status: 400 }
      );
    }

    if (rawThreadId === 'legacy') {
      const { error } = await supabase
        .from('coach_messages')
        .delete()
        .eq('user_id', user.id)
        .eq('target_lang', `${activeLang}::translate`);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true, deletedThreadId: rawThreadId });
    }

    const scopesToDelete =
      rawMode === 'dialog' || rawMode === 'translate'
        ? [getScopeLangForThread(activeLang, rawMode, rawThreadId)]
        : [
            getScopeLangForThread(activeLang, 'translate', rawThreadId),
            getScopeLangForThread(activeLang, 'dialog', rawThreadId),
          ];

    const { error } = await supabase
      .from('coach_messages')
      .delete()
      .eq('user_id', user.id)
      .in('target_lang', scopesToDelete);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, deletedThreadId: rawThreadId });
  }

  const translatePrefix = `${activeLang}::translate%`;
  const dialogPrefix = `${activeLang}::dialog%`;
  const { error } = await supabase
    .from('coach_messages')
    .delete()
    .eq('user_id', user.id)
    .or(`target_lang.like.${translatePrefix},target_lang.like.${dialogPrefix}`);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deletedThreadId: 'all' });
}
