import { todayDateString } from '@/types/database';

export interface ParsedV1VocabRow {
  word: string;
  meaning: string;
  ipa_phonetics: string;
  example: string;
  example_translation: string;
  unit: string;
  notes: string;
  created_at: string;
  reps: number;
  ef: number;
  interval_days: number;
  due_date: string;
  last_review: string | null;
  lapses: number;
  total_reviews: number;
  correct_count: number;
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, embedded commas,
 * escaped quotes (""), and CRLF/LF newlines.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function normalizeDate(raw: string | undefined): string | null {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) {
    return v.slice(0, 10);
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function normalizeTimestamp(raw: string | undefined): string {
  const v = String(raw || '').trim();
  if (!v) return new Date().toISOString();
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

function safeInt(raw: string | undefined, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : fallback;
}

function safeEf(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1.3 || n > 5.0) return 2.5;
  return Math.round(n * 100) / 100;
}

/**
 * Maps Duo-Review V1 Google Sheets CSV export (VOCAB_HEADERS):
 * ID, Word, Meaning, Example, ExampleTranslation, Unit, Notes, Added,
 * Repetitions, EaseFactor, IntervalDays, DueDate, LastReview, Lapses,
 * TotalReviews, CorrectCount
 */
export function parseV1VocabCsv(csvText: string): {
  rows: ParsedV1VocabRow[];
  skippedCount: number;
} {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { rows: [], skippedCount: 0 };
  }

  const headerRow = matrix[0].map((h) => h.trim().toLowerCase());
  const colIndex = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headerRow.indexOf(c.toLowerCase());
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iWord = colIndex(['word', 'kata']);
  const iMeaning = colIndex(['meaning', 'arti']);
  const iIpa = colIndex(['ipa', 'ipa_phonetics', 'phonetics']);
  const iExample = colIndex(['example', 'contoh']);
  const iExTr = colIndex(['exampletranslation', 'example_translation', 'terjemahan']);
  const iUnit = colIndex(['unit', 'section', 'topic']);
  const iNotes = colIndex(['notes', 'catatan']);
  const iAdded = colIndex(['added', 'created_at', 'createdat']);
  const iReps = colIndex(['repetitions', 'reps']);
  const iEf = colIndex(['easefactor', 'ef', 'ease_factor']);
  const iInterval = colIndex(['intervaldays', 'interval_days', 'interval']);
  const iDue = colIndex(['duedate', 'due_date', 'due']);
  const iLastReview = colIndex(['lastreview', 'last_review']);
  const iLapses = colIndex(['lapses']);
  const iTotal = colIndex(['totalreviews', 'total_reviews', 'total']);
  const iCorrect = colIndex(['correctcount', 'correct_count', 'correct']);

  if (iWord === -1) {
    throw new Error(
      'Header CSV tidak valid: kolom "Word" tidak ditemukan. Pastikan kamu export dari tab Vocab_<username> V1.'
    );
  }

  const today = todayDateString();
  const dedup = new Map<string, ParsedV1VocabRow>();
  let skippedCount = 0;

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const word = String(row[iWord] ?? '').trim();
    const meaning = iMeaning >= 0 ? String(row[iMeaning] ?? '').trim() : '';

    if (!word || !meaning) {
      skippedCount++;
      continue;
    }

    const key = word.toLowerCase();
    dedup.set(key, {
      word,
      meaning,
      ipa_phonetics: iIpa >= 0 ? String(row[iIpa] ?? '').trim() : '',
      example: iExample >= 0 ? String(row[iExample] ?? '').trim() : '',
      example_translation: iExTr >= 0 ? String(row[iExTr] ?? '').trim() : '',
      unit: iUnit >= 0 ? String(row[iUnit] ?? '').trim() : 'Import V1',
      notes: iNotes >= 0 ? String(row[iNotes] ?? '').trim() : '',
      created_at: normalizeTimestamp(iAdded >= 0 ? row[iAdded] : undefined),
      reps: safeInt(iReps >= 0 ? row[iReps] : undefined, 0),
      ef: safeEf(iEf >= 0 ? row[iEf] : undefined),
      interval_days: safeInt(iInterval >= 0 ? row[iInterval] : undefined, 0),
      due_date: normalizeDate(iDue >= 0 ? row[iDue] : undefined) || today,
      last_review: normalizeDate(iLastReview >= 0 ? row[iLastReview] : undefined),
      lapses: safeInt(iLapses >= 0 ? row[iLapses] : undefined, 0),
      total_reviews: safeInt(iTotal >= 0 ? row[iTotal] : undefined, 0),
      correct_count: safeInt(iCorrect >= 0 ? row[iCorrect] : undefined, 0),
    });
  }

  return { rows: Array.from(dedup.values()), skippedCount };
}
