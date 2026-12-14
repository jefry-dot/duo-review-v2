import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { synthesizeSpeechTts, type TtsSpeakerTurn } from '@/lib/ai/router';

export async function POST(request: Request) {
  const { user, isConfigured } = await getAuthenticatedContext();
  if (!isConfigured || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: {
    mode?: 'single' | 'multi';
    text?: string;
    voice?: string;
    style?: string;
    turns?: TtsSpeakerTurn[];
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const mode = body.mode === 'multi' ? 'multi' : 'single';

  if (mode === 'multi') {
    const turns = Array.isArray(body.turns)
      ? body.turns
          .map((t) => ({
            speaker: String(t.speaker || 'Woman').trim(),
            text: String(t.text || '').trim(),
            style: t.style ? String(t.style).trim() : undefined,
          }))
          .filter((t) => t.text)
      : [];

    if (!turns.length) {
      return NextResponse.json(
        { error: 'Dialog turns kosong.' },
        { status: 400 }
      );
    }

    const uniqueSpeakers = Array.from(new Set(turns.map((t) => t.speaker)));
    const voicePool = ['Kore', 'Puck', 'Fenrir', 'Aoede'];
    const speakers = uniqueSpeakers.map((sp, idx) => {
      const lower = sp.toLowerCase();
      if (lower.includes('man') && !lower.includes('woman')) {
        return { speaker: sp, voice: 'Puck' };
      }
      if (lower.includes('woman') || lower.includes('female')) {
        return { speaker: sp, voice: 'Kore' };
      }
      return { speaker: sp, voice: voicePool[idx % voicePool.length] };
    });

    try {
      const result = await synthesizeSpeechTts({
        mode: 'multi',
        turns,
        speakers,
      });

      return NextResponse.json({
        audioDataUrl: `data:${result.mimeType};base64,${result.data}`,
        mimeType: result.mimeType,
        model: result.model,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghasilkan audio multi-speaker TTS.',
        },
        { status: 503 }
      );
    }
  }

  // Single-speaker TTS
  const text = String(body.text || '').trim();
  if (!text) {
    return NextResponse.json({ error: 'Teks TTS kosong.' }, { status: 400 });
  }

  const ALLOWED_TTS_VOICES = new Set([
    'Kore',
    'Puck',
    'Fenrir',
    'Aoede',
    'Charon',
    'Zephyr',
    'Leda',
    'Orus',
  ]);
  const requestedVoice = String(body.voice || 'Kore').trim();
  const safeVoice = ALLOWED_TTS_VOICES.has(requestedVoice)
    ? requestedVoice
    : 'Kore';

  try {
    const result = await synthesizeSpeechTts({
      mode: 'single',
      text: text.slice(0, 1200),
      voice: safeVoice,
      style: body.style || 'clear, natural American English teacher pronunciation',
    });

    return NextResponse.json({
      audioDataUrl: `data:${result.mimeType};base64,${result.data}`,
      mimeType: result.mimeType,
      model: result.model,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Gagal menghasilkan audio TTS.',
      },
      { status: 503 }
    );
  }
}
