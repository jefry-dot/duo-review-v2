import { GoogleGenAI, Modality } from '@google/genai';

/**
 * Multi-Key Gemini (@google/genai Interactions API) + Groq Fallback Router
 * Strictly enforces current Gemini 3.8 / 3.5 models and omits deprecated sampling params
 * (temperature, top_p, top_k) on Gemini 3.5/3.8 Interactions API calls.
 */

export const GEMINI_TEXT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'] as const;
export const GEMINI_FAST_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] as const;
export const GEMINI_TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe' as const;
export const GEMINI_LIVE_MODEL = 'gemini-3.8-live' as const;

const GROQ_MODELS = ['llama-3.3-70b-versatile'] as const;

function parseKeyList(rawValues: (string | undefined)[]): string[] {
  const keys: string[] = [];
  for (const raw of rawValues) {
    if (!raw) continue;
    raw
      .split(/[,;\n]/)
      .map((k) => k.replace(/^["']|["']$/g, '').trim())
      .filter(Boolean)
      .forEach((k) => keys.push(k));
  }
  return Array.from(new Set(keys));
}

export function getGeminiApiKeys(): string[] {
  const numbered = Object.entries(process.env)
    .filter(([k]) => /^GEMINI_(API_)?KEY_\d+$/i.test(k))
    .map(([, v]) => v);

  return parseKeyList([
    process.env.GEMINI_API_KEYS,
    process.env.GEMINI_API_KEY,
    ...numbered,
  ]);
}

export function getGroqApiKeys(): string[] {
  const numbered = Object.entries(process.env)
    .filter(([k]) => /^GROQ_(API_)?KEY_\d+$/i.test(k))
    .map(([, v]) => v);

  return parseKeyList([
    process.env.GROQ_API_KEYS,
    process.env.GROQ_API_KEY,
    process.env.GROQ_KEY,
    ...numbered,
  ]);
}

export function hasAnyAiConfigured(): boolean {
  return getGeminiApiKeys().length > 0 || getGroqApiKeys().length > 0;
}

export function cleanJsonText(rawText: string): string {
  const trimmed = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  // If the model wrapped JSON with stray prose, locate the outermost JSON object/array
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    const firstObj = trimmed.indexOf('{');
    const lastObj = trimmed.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      return trimmed.slice(firstObj, lastObj + 1);
    }
  }
  return trimmed;
}

async function callGroqJson<T>(prompt: string): Promise<T | null> {
  const groqKeys = getGroqApiKeys();
  if (!groqKeys.length) return null;

  for (const apiKey of groqKeys) {
    for (const model of GROQ_MODELS) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          signal: AbortSignal.timeout(12_000),
          body: JSON.stringify({
            model,
            messages: [
              {
                role: 'system',
                content:
                  'You are an expert language teacher JSON generator. Respond ONLY with valid raw JSON without markdown fences.',
              },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_object' },
          }),
        });

        if (!res.ok) continue;
        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content || '';
        if (!content) continue;
        return JSON.parse(cleanJsonText(content)) as T;
      } catch {
        // Rotate to next Groq model/key
      }
    }
  }

  return null;
}

export async function generateAiJson<T>(
  prompt: string,
  options?: {
    tier?: 'standard' | 'fast';
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
    systemInstruction?: string;
    allowGroqFallback?: boolean;
    preferGroq?: boolean;
  }
): Promise<T> {
  const geminiKeys = getGeminiApiKeys();
  const models =
    options?.tier === 'fast' ? GEMINI_FAST_MODELS : GEMINI_TEXT_MODELS;
  const allowGroq = options?.allowGroqFallback !== false;
  const preferGroq = Boolean(options?.preferGroq);

  if (preferGroq && allowGroq) {
    const groqFastResult = await callGroqJson<T>(prompt);
    if (groqFastResult !== null) {
      return groqFastResult;
    }
  }

  const errors: string[] = [];

  for (let k = 0; k < geminiKeys.length; k++) {
    const apiKey = geminiKeys[k];
    const client = new GoogleGenAI({ apiKey });

    for (const model of models) {
      try {
        const resolvedThinkingLevel =
          options?.thinkingLevel === 'minimal' && model === 'gemini-3.8-flash'
            ? 'low'
            : options?.tier === 'fast' && model === 'gemini-3.8-flash'
              ? 'low'
              : options?.thinkingLevel;

        const timeoutMs = options?.tier === 'fast' ? 16_000 : 35_000;
        const interactionPromise = client.interactions.create({
          model,
          input: prompt,
          ...(options?.systemInstruction
            ? { system_instruction: options.systemInstruction }
            : {}),
          ...(resolvedThinkingLevel
            ? { generation_config: { thinking_level: resolvedThinkingLevel } }
            : {}),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
        });

        const interaction = await Promise.race([
          interactionPromise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs)
          ),
        ]);

        const rawText = interaction.output_text || '';
        if (!rawText) {
          errors.push(`Key#${k + 1} [${model}]: empty response`);
          continue;
        }
        return JSON.parse(cleanJsonText(rawText)) as T;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Key#${k + 1} [${model}]: ${msg.slice(0, 140)}`);

        // Skip remaining models on this key if API key itself is invalid
        if (msg.includes('API_KEY_INVALID') || msg.includes('401')) {
          break;
        }
      }
    }
  }

  if (allowGroq && !preferGroq) {
    const groqResult = await callGroqJson<T>(prompt);
    if (groqResult !== null) {
      return groqResult;
    }
  }

  if (!geminiKeys.length && !getGroqApiKeys().length) {
    throw new Error(
      'API Key AI belum dikonfigurasi. Tambahkan GEMINI_API_KEYS di .env.local.'
    );
  }

  console.error('[AI Router] All providers failed:', errors.join(' | '));
  throw new Error(
    'Layanan AI sedang sibuk atau kuota tercapai. Silakan coba beberapa saat lagi ya.'
  );
}

function normalizeGeminiAudioMime(mimeType: string): string {
  const base = String(mimeType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  // Safari/iOS MediaRecorder outputs audio/mp4; Gemini supports audio/m4a (same MP4 audio container)
  if (base === 'audio/mp4' || base === 'audio/x-m4a' || base === 'video/mp4') {
    return 'audio/m4a';
  }
  if (base === 'audio/x-wav') return 'audio/wav';
  return base || 'audio/webm';
}

export async function generateMultimodalAudioJson<T>(
  prompt: string,
  audioBase64: string,
  mimeType: string
): Promise<T> {
  const geminiKeys = getGeminiApiKeys();
  if (!geminiKeys.length) {
    throw new Error(
      'GEMINI_API_KEYS belum diatur. Analisis audio membutuhkan Gemini 3.8 Flash.'
    );
  }

  const normalizedMime = normalizeGeminiAudioMime(mimeType);
  const errors: string[] = [];

  for (let k = 0; k < geminiKeys.length; k++) {
    const client = new GoogleGenAI({ apiKey: geminiKeys[k] });
    for (const model of GEMINI_TEXT_MODELS) {
      try {
        const interaction = await client.interactions.create({
          model,
          input: [
            { type: 'text', text: prompt },
            {
              type: 'audio',
              data: audioBase64,
              mime_type: normalizedMime as
                | 'audio/wav'
                | 'audio/mp3'
                | 'audio/aiff'
                | 'audio/aac'
                | 'audio/ogg'
                | 'audio/flac',
            },
          ],
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
        });

        const text = interaction.output_text || '';
        if (text) {
          return JSON.parse(cleanJsonText(text)) as T;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Key#${k + 1} [${model}]: ${msg.slice(0, 120)}`);
        if (msg.includes('API_KEY_INVALID')) break;
      }
    }
  }

  console.error('[AI Multimodal Audio] Failed:', errors.join(' | '));
  throw new Error('Gagal menganalisis rekaman suara. Coba rekam ulang sebentar lagi.');
}

export interface MultimodalInputFile {
  dataBase64: string;
  mimeType: string;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function stripDataUrlPrefix(raw: string): string {
  const trimmed = String(raw || '').trim();
  const idx = trimmed.indexOf(';base64,');
  if (trimmed.startsWith('data:') && idx !== -1) {
    return trimmed.slice(idx + 8).trim();
  }
  return trimmed;
}

function normalizeMultimodalMime(rawMime: string): string {
  const base = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return base;
}

export async function generateMultimodalFilesJson<T>(
  prompt: string,
  files: MultimodalInputFile[],
  options?: { systemInstruction?: string }
): Promise<T> {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('Tidak ada file gambar atau PDF yang dikirim untuk dianalisis.');
  }

  const geminiKeys = getGeminiApiKeys();
  if (!geminiKeys.length) {
    throw new Error(
      'GEMINI_API_KEYS belum diatur. Analisis screenshot/PDF membutuhkan Gemini 3.8 Flash.'
    );
  }

  const fileBlocks: Array<
    | { type: 'document'; data: string; mime_type: 'application/pdf' }
    | {
        type: 'image';
        data: string;
        mime_type:
          | 'image/png'
          | 'image/jpeg'
          | 'image/webp'
          | 'image/heic'
          | 'image/heif';
      }
  > = [];

  for (const file of files) {
    const cleanData = stripDataUrlPrefix(file.dataBase64);
    if (!cleanData) continue;
    const mime = normalizeMultimodalMime(file.mimeType);

    if (mime === 'application/pdf') {
      fileBlocks.push({
        type: 'document',
        data: cleanData,
        mime_type: 'application/pdf',
      });
    } else if (ALLOWED_IMAGE_MIMES.has(mime)) {
      fileBlocks.push({
        type: 'image',
        data: cleanData,
        mime_type: mime as
          | 'image/png'
          | 'image/jpeg'
          | 'image/webp'
          | 'image/heic'
          | 'image/heif',
      });
    } else {
      throw new Error(`Format file tidak didukung: ${mime || 'tidak diketahui'}`);
    }
  }

  if (!fileBlocks.length) {
    throw new Error('Data file kosong atau tidak valid.');
  }

  const errors: string[] = [];

  for (let k = 0; k < geminiKeys.length; k++) {
    const client = new GoogleGenAI({ apiKey: geminiKeys[k] });

    for (const model of GEMINI_TEXT_MODELS) {
      try {
        const interaction = await client.interactions.create({
          model,
          input: [{ type: 'text', text: prompt }, ...fileBlocks],
          ...(options?.systemInstruction
            ? { system_instruction: options.systemInstruction }
            : {}),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
        });

        const rawText = interaction.output_text || '';
        if (!rawText) {
          errors.push(`Key#${k + 1} [${model}]: empty response`);
          continue;
        }
        return JSON.parse(cleanJsonText(rawText)) as T;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Key#${k + 1} [${model}]: ${msg.slice(0, 140)}`);
        if (msg.includes('API_KEY_INVALID') || msg.includes('401')) {
          break;
        }
      }
    }
  }

  console.error('[AI Multimodal Files] Failed:', errors.join(' | '));
  throw new Error(
    'Layanan AI sedang sibuk saat membaca screenshot/PDF. Silakan coba beberapa saat lagi ya.'
  );
}

export async function transcribeAudioVerbatim(
  audioBase64: string,
  mimeType: string,
  languageCode?: string
): Promise<string> {
  const geminiKeys = getGeminiApiKeys();
  if (!geminiKeys.length) return '';

  const normalizedMime = normalizeGeminiAudioMime(mimeType);

  for (const apiKey of geminiKeys) {
    try {
      const client = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: 'v1beta' },
      });

      const interaction = await client.interactions.create({
        model: GEMINI_TRANSCRIBE_MODEL,
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: normalizedMime as
              | 'audio/wav'
              | 'audio/mp3'
              | 'audio/aiff'
              | 'audio/aac'
              | 'audio/ogg'
              | 'audio/flac',
          },
        ],
        store: false,
        generation_config: {
          transcription_config: {
            mode: 'verbatim',
            ...(languageCode ? { language_codes: [languageCode] } : {}),
          },
        },
      });

      if (interaction.output_text?.trim()) {
        return interaction.output_text.trim();
      }
    } catch {
      // Try next key or fall back cleanly to multimodal Flash transcript
    }
  }
  return '';
}

export interface TtsSpeakerTurn {
  speaker: string;
  text: string;
  style?: string;
}

export async function synthesizeSpeechTts(params: {
  mode: 'single' | 'multi';
  text?: string;
  style?: string;
  voice?: string;
  turns?: TtsSpeakerTurn[];
  speakers?: Array<{ speaker: string; voice: string }>;
}): Promise<{ data: string; mimeType: string; model: string }> {
  const geminiKeys = getGeminiApiKeys();
  if (!geminiKeys.length) {
    throw new Error('GEMINI_API_KEYS belum diatur untuk Gemini 3.8 TTS.');
  }

  const errors: string[] = [];

  for (let k = 0; k < geminiKeys.length; k++) {
    const client = new GoogleGenAI({
      apiKey: geminiKeys[k],
      httpOptions: { apiVersion: 'v1beta' },
    });

    for (const model of GEMINI_TTS_MODELS) {
      try {
        if (params.mode === 'multi' && params.turns?.length) {
          const speakers = params.speakers || [
            { speaker: 'Man', voice: 'Puck' },
            { speaker: 'Woman', voice: 'Kore' },
          ];
          const interaction = await client.interactions.create({
            model,
            input: [
              {
                type: 'user_input',
                content: params.turns.map((turn) => ({
                  type: 'text' as const,
                  text: turn.text,
                  annotations: [
                    {
                      type: 'speech_metadata' as const,
                      speaker: turn.speaker,
                      ...(turn.style ? { style: turn.style } : {}),
                    },
                  ],
                })),
              },
            ],
            store: false,
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: { speakers },
            },
          });

          const audio = interaction.output_audio;
          if (audio?.data) {
            return {
              data: audio.data,
              mimeType: audio.mime_type || 'audio/wav',
              model,
            };
          }
        } else {
          const interaction = await client.interactions.create({
            model,
            input: [
              {
                type: 'user_input',
                content: [
                  {
                    type: 'text',
                    text: params.text || '',
                    annotations: [
                      {
                        type: 'speech_metadata',
                        style: params.style || 'clear, natural, and articulated',
                      },
                    ],
                  },
                ],
              },
            ],
            store: false,
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [{ voice: params.voice || 'Kore' }],
            },
          });

          const audio = interaction.output_audio;
          if (audio?.data) {
            return {
              data: audio.data,
              mimeType: audio.mime_type || 'audio/wav',
              model,
            };
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Key#${k + 1} [${model}]: ${msg.slice(0, 120)}`);
        if (msg.includes('API_KEY_INVALID')) break;
      }
    }
  }

  console.error('[AI TTS] Failed:', errors.join(' | '));
  throw new Error('Gagal membuat audio TTS saat ini.');
}

export async function createLiveEphemeralToken(params: {
  systemInstruction: string;
  voiceName?: string;
}): Promise<{ token: string; model: string; expireTime: string }> {
  const geminiKeys = getGeminiApiKeys();
  if (!geminiKeys.length) {
    throw new Error('GEMINI_API_KEYS belum diatur untuk Live Voice Tutor.');
  }

  const expireTime = new Date(Date.now() + 25 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  const errors: string[] = [];

  for (let k = 0; k < geminiKeys.length; k++) {
    try {
      const client = new GoogleGenAI({
        apiKey: geminiKeys[k],
        httpOptions: { apiVersion: 'v1beta' },
      });

      const authToken = await client.authTokens.create({
        config: {
          uses: 1,
          expireTime,
          newSessionExpireTime,
          liveConnectConstraints: {
            model: GEMINI_LIVE_MODEL,
            config: {
              sessionResumption: {},
              responseModalities: [Modality.AUDIO],
              systemInstruction: {
                parts: [{ text: params.systemInstruction }],
              },
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: params.voiceName || 'Puck',
                  },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
          },
        },
      });

      if (authToken.name) {
        return {
          token: authToken.name,
          model: GEMINI_LIVE_MODEL,
          expireTime,
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`Key#${k + 1}: ${msg.slice(0, 140)}`);
    }
  }

  console.error('[AI Live Token] Failed:', errors.join(' | '));
  throw new Error('Gagal membuat token sesi Live Voice. Cek GEMINI_API_KEYS.');
}
