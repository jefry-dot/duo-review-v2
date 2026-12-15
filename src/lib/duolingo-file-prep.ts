'use client';

import type {
  DuolingoExtractedWord,
  DuolingoMistake,
  DuolingoPattern,
  DuolingoScanResult,
  DuolingoSourceType,
} from '@/types/database';

export const NATIVE_PDF_MAX_BYTES = 2_800_000; // <= 2.8 MB binary (~3.7 MB Base64), safe under 4.5 MB Vercel limit
export const HEIC_RAW_MAX_BYTES = 2_500_000;
export const MAX_PDF_PAGES = 24;
export const MAX_BATCH_IMAGES = 6;
export const MAX_BATCH_BASE64_CHARS = 3_500_000;
const MAX_MERGED_AUTO_SELECTED = 10;

export interface PreparedImagePayload {
  dataBase64: string;
  mimeType: string;
  previewUrl: string;
  byteSize: number;
}

export interface PreparedPdfPayload {
  dataBase64: string;
  mimeType: 'application/pdf';
  byteSize: number;
}

export interface CompressedPdfPage {
  dataBase64: string;
  mimeType: 'image/jpeg';
  pageNumber: number;
}

export interface AnalyzeBatchFile {
  dataBase64: string;
  mimeType: string;
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(';base64,');
  if (idx !== -1) {
    return dataUrl.slice(idx + 8);
  }
  return dataUrl;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

function isHeicFile(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  return (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  );
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memproses gambar di browser.'));
    img.src = src;
  });
}

/**
 * Compresses an image file via canvas to JPEG (maxWidth 1280, quality 0.8).
 * Always revokes temporary object URLs and falls back cleanly for HEIC/HEIF
 * on browsers that cannot decode HEIC natively (Chrome/Edge/Android).
 */
export async function compressImageFile(
  file: File,
  maxWidth = 1280,
  quality = 0.8
): Promise<PreparedImagePayload> {
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await loadHtmlImage(objectUrl);

    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;
    const scale = srcW > maxWidth ? maxWidth / srcW : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas tidak tersedia di browser ini.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    // Release canvas backing store immediately (important on mobile)
    canvas.width = 0;
    canvas.height = 0;

    const dataBase64 = stripDataUrlPrefix(dataUrl);
    const approxBytes = Math.round((dataBase64.length * 3) / 4);

    return {
      dataBase64,
      mimeType: 'image/jpeg',
      previewUrl: dataUrl,
      byteSize: approxBytes,
    };
  } catch (err) {
    if (isHeicFile(file)) {
      if (file.size <= HEIC_RAW_MAX_BYTES) {
        const rawDataUrl = await readFileAsDataUrl(file);
        const dataBase64 = stripDataUrlPrefix(rawDataUrl);
        const rawMime = String(file.type || '').toLowerCase();
        const mimeType =
          rawMime === 'image/heif' || file.name.toLowerCase().endsWith('.heif')
            ? 'image/heif'
            : 'image/heic';
        return {
          dataBase64,
          mimeType,
          previewUrl: '',
          byteSize: file.size,
        };
      }
      throw new Error(
        'Format HEIC terlalu besar di browser ini. Coba ubah ke JPG/PNG atau tempel screenshot langsung.'
      );
    }

    if (err instanceof Error && err.message) {
      throw err;
    }
    throw new Error('Gambar gagal dibaca. Gunakan format JPG, PNG, atau WebP.');
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Reads a small PDF (<= 2.8 MB binary) directly as Base64 for native Gemini 3.8 Flash document input.
 */
export async function readPdfAsBase64(file: File): Promise<PreparedPdfPayload> {
  const dataUrl = await readFileAsDataUrl(file);
  return {
    dataBase64: stripDataUrlPrefix(dataUrl),
    mimeType: 'application/pdf',
    byteSize: file.size,
  };
}

/**
 * Dynamically loads pdfjs-dist ONLY for large PDFs (> 2.8 MB), renders up to 24 pages
 * to compressed JPEG pages (~1100px wide, quality 0.78), and aggressively cleans up
 * per-page resources to prevent OOM crashes on mobile browsers.
 */
export async function renderPdfToCompressedPages(
  file: File,
  onProgress?: (page: number, total: number, originalTotal: number) => void
): Promise<{ pages: CompressedPdfPage[]; originalTotalPages: number }> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  const pages: CompressedPdfPage[] = [];
  const originalTotalPages = pdf.numPages;
  const totalToRender = Math.min(originalTotalPages, MAX_PDF_PAGES);
  const canvas = document.createElement('canvas');

  try {
    for (let pageNum = 1; pageNum <= totalToRender; pageNum += 1) {
      onProgress?.(pageNum, totalToRender, originalTotalPages);
      const page = await pdf.getPage(pageNum);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const targetScale = Math.min(
          2,
          Math.max(0.5, 1100 / Math.max(1, baseViewport.width))
        );
        const viewport = page.getViewport({ scale: targetScale });

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Gagal menyiapkan kanvas halaman PDF.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        }).promise;

        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        pages.push({
          dataBase64: stripDataUrlPrefix(dataUrl),
          mimeType: 'image/jpeg',
          pageNumber: pageNum,
        });
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    try {
      await pdf.cleanup();
    } catch {
      // ignore cleanup errors
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore destroy errors
    }
  }

  if (pages.length === 0) {
    throw new Error('PDF tidak memiliki halaman yang bisa dibaca.');
  }

  return { pages, originalTotalPages };
}

/**
 * Splits prepared files into Vercel-safe batches:
 * max 6 items OR max 3.5M Base64 characters per batch (whichever hits first).
 */
export function buildAnalyzeBatches(
  files: AnalyzeBatchFile[]
): AnalyzeBatchFile[][] {
  const batches: AnalyzeBatchFile[][] = [];
  let current: AnalyzeBatchFile[] = [];
  let currentChars = 0;

  for (const file of files) {
    const len = file.dataBase64.length;
    const exceedsCount = current.length >= MAX_BATCH_IMAGES;
    const exceedsChars =
      current.length > 0 && currentChars + len > MAX_BATCH_BASE64_CHARS;

    if (exceedsCount || exceedsChars) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(file);
    currentChars += len;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

/**
 * Merges multiple DuolingoScanResult batches into one clean deduplicated summary.
 */
export function mergeDuolingoScanResults(
  results: DuolingoScanResult[],
  overrideSourceType?: DuolingoSourceType
): DuolingoScanResult {
  if (results.length === 0) {
    return {
      isEmptyMaterial: true,
      emptyReason: 'Belum ada hasil analisis yang diterima.',
      summaryTitle: '',
      activitySummary: '',
      estimatedLevel: '',
      topics: [],
      patterns: [],
      mistakesDetected: [],
      words: [],
      sourceType: overrideSourceType || 'images',
      pageCount: 0,
    };
  }

  const totalPageCount = results.reduce(
    (sum, r) => sum + Math.max(0, Number(r.pageCount) || 0),
    0
  );

  const valid = results.filter((r) => !r.isEmptyMaterial);
  if (valid.length === 0) {
    return {
      ...results[0],
      isEmptyMaterial: true,
      sourceType: overrideSourceType || results[0].sourceType,
      pageCount: totalPageCount,
    };
  }

  const first = valid[0];
  const distinctSummaries = Array.from(
    new Set(
      valid
        .map((r) => r.activitySummary.trim())
        .filter(Boolean)
    )
  ).slice(0, 2);

  const topics = Array.from(
    new Set(
      valid
        .flatMap((r) => r.topics || [])
        .map((t) => t.trim())
        .filter(Boolean)
    )
  ).slice(0, 5);

  const patternMap = new Map<string, DuolingoPattern>();
  for (const r of valid) {
    for (const p of r.patterns || []) {
      const key = p.pattern.trim().toLowerCase();
      if (key && !patternMap.has(key)) {
        patternMap.set(key, p);
      }
    }
  }

  const mistakeMap = new Map<string, DuolingoMistake>();
  for (const r of valid) {
    for (const m of r.mistakesDetected || []) {
      const key = `${m.wrongText.trim().toLowerCase()}|${m.correctText.trim().toLowerCase()}`;
      if (key !== '|' && !mistakeMap.has(key)) {
        mistakeMap.set(key, m);
      }
    }
  }

  const wordMap = new Map<string, DuolingoExtractedWord>();
  for (const r of valid) {
    for (const w of r.words || []) {
      const key = w.word.trim().toLowerCase();
      if (!key) continue;
      const prev = wordMap.get(key);
      if (
        !prev ||
        (!prev.fromMistake && w.fromMistake) ||
        (!prev.autoSelected && w.autoSelected && !w.alreadyExists)
      ) {
        wordMap.set(key, {
          ...w,
          fromMistake: Boolean(prev?.fromMistake || w.fromMistake),
        });
      }
    }
  }

  const mergedWords = Array.from(wordMap.values()).sort((a, b) => {
    const rank = (x: DuolingoExtractedWord) => {
      if (!x.alreadyExists && x.fromMistake) return 0;
      if (!x.alreadyExists && x.autoSelected) return 1;
      if (!x.alreadyExists) return 2;
      if (x.fromMistake) return 3;
      return 4;
    };
    return rank(a) - rank(b);
  });

  let selectedNewCount = 0;
  const finalWords = mergedWords.map((w) => {
    if (w.alreadyExists) return { ...w, autoSelected: false };
    if (w.fromMistake || w.autoSelected) {
      if (selectedNewCount < MAX_MERGED_AUTO_SELECTED) {
        selectedNewCount += 1;
        return { ...w, autoSelected: true };
      }
    }
    return { ...w, autoSelected: false };
  });

  return {
    isEmptyMaterial: false,
    emptyReason: '',
    summaryTitle: first.summaryTitle || 'Latihan Duolingo Hari Ini',
    activitySummary: distinctSummaries.join(' '),
    estimatedLevel:
      valid.find((r) => r.estimatedLevel)?.estimatedLevel || first.estimatedLevel,
    topics,
    patterns: Array.from(patternMap.values()).slice(0, 5),
    mistakesDetected: Array.from(mistakeMap.values()).slice(0, 10),
    words: finalWords,
    sourceType: overrideSourceType || first.sourceType,
    pageCount: Math.max(1, totalPageCount),
  };
}
