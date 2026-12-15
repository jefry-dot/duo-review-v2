'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileText,
  Image as ImageIcon,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { playSoundFx } from '@/lib/audio-fx';
import {
  buildAnalyzeBatches,
  compressImageFile,
  mergeDuolingoScanResults,
  NATIVE_PDF_MAX_BYTES,
  readPdfAsBase64,
  renderPdfToCompressedPages,
  type AnalyzeBatchFile,
} from '@/lib/duolingo-file-prep';
import {
  todayDateString,
  type DuolingoScanResult,
  type DuolingoSourceType,
} from '@/types/database';

type ModalPhase = 'select' | 'analyzing' | 'preview' | 'manual' | 'json';

interface QueuedImageItem {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  isHeic: boolean;
}

export interface DuolingoScanModalProps {
  open: boolean;
  initialPhase?: 'select' | 'manual';
  onClose: () => void;
  onSaved: (payload: {
    logId: string;
    startNow: boolean;
    savedCount: number;
    resetCount: number;
  }) => void;
  onFallbackManualSaved?: () => void;
}

const MAX_IMAGES = 20;

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

function isImageCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  return (
    mime.startsWith('image/') ||
    name.endsWith('.heic') ||
    name.endsWith('.heif') ||
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.webp')
  );
}

function isPdfCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  return mime === 'application/pdf' || name.endsWith('.pdf');
}

export function DuolingoScanModal(props: DuolingoScanModalProps) {
  if (!props.open) return null;
  return <DuolingoScanModalContent {...props} />;
}

function DuolingoScanModalContent({
  initialPhase = 'select',
  onClose,
  onSaved,
  onFallbackManualSaved,
}: DuolingoScanModalProps) {
  const { profile } = useAppContext();
  const { toast } = useToast();

  const [phase, setPhase] = useState<ModalPhase>(initialPhase);
  const [queuedImages, setQueuedImages] = useState<QueuedImageItem[]>([]);
  const [queuedPdf, setQueuedPdf] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [progressText, setProgressText] = useState('Menyiapkan layar Duolingo...');
  const [progressSub, setProgressSub] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [scanResult, setScanResult] = useState<DuolingoScanResult | null>(null);
  const [selectedNewKeys, setSelectedNewKeys] = useState<Set<string>>(new Set());
  const [resetExistingIds, setResetExistingIds] = useState<Set<string>>(new Set());
  const [showOptionalWords, setShowOptionalWords] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Manual fallback & instant JSON paste state
  const [manualText, setManualText] = useState('');
  const [manualSaving, setManualSaving] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonChecking, setJsonChecking] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queuedImagesRef = useRef<QueuedImageItem[]>([]);

  useEffect(() => {
    queuedImagesRef.current = queuedImages;
  }, [queuedImages]);

  const clearPreviews = useCallback((items: QueuedImageItem[]) => {
    for (const item of items) {
      if (item.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
  }, []);

  const resetModalState = useCallback(
    (nextPhase: ModalPhase) => {
      clearPreviews(queuedImagesRef.current);
      setPhase(nextPhase);
      setQueuedImages([]);
      setQueuedPdf(null);
      setIsDragging(false);
      setErrorMsg('');
      setProgressText('Menyiapkan layar Duolingo...');
      setProgressSub('');
      setScanResult(null);
      setSelectedNewKeys(new Set());
      setResetExistingIds(new Set());
      setShowOptionalWords(false);
      setIsSaving(false);
      setManualText('');
      setManualSaving(false);
      setJsonText('');
      setJsonChecking(false);
    },
    [clearPreviews]
  );

  useEffect(() => {
    return () => {
      clearPreviews(queuedImagesRef.current);
    };
  }, [clearPreviews]);

  const addIncomingFiles = useCallback(
    (incoming: File[], fromPaste = false) => {
      if (!incoming.length) return;
      setErrorMsg('');

      const pdfs = incoming.filter(isPdfCandidate);
      const imgs = incoming.filter(isImageCandidate);

      if (pdfs.length === 0 && imgs.length === 0) {
        toast('Pilih gambar screenshot (JPG/PNG/WebP/HEIC) atau file PDF ya.');
        return;
      }

      if (pdfs.length > 0) {
        setQueuedPdf(pdfs[0]);
        if (pdfs.length > 1) {
          toast('1 file PDF dipilih (kirim 1 PDF per analisis).');
        }
      }

      if (imgs.length > 0) {
        setQueuedImages((prev) => {
          const remaining = Math.max(0, MAX_IMAGES - prev.length);
          if (remaining === 0) {
            toast(`Maksimal ${MAX_IMAGES} screenshot dalam 1 analisis.`);
            return prev;
          }
          const accepted = imgs.slice(0, remaining);
          if (imgs.length > remaining) {
            toast(`Maksimal ${MAX_IMAGES} screenshot. Sisanya dilewati.`);
          }
          const nextItems: QueuedImageItem[] = accepted.map((file, idx) => {
            const lowerName = file.name.toLowerCase();
            const isHeic =
              file.type.toLowerCase().includes('heic') ||
              file.type.toLowerCase().includes('heif') ||
              lowerName.endsWith('.heic') ||
              lowerName.endsWith('.heif');
            return {
              id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
              file,
              previewUrl: isHeic ? '' : URL.createObjectURL(file),
              name: file.name || `Screenshot ${prev.length + idx + 1}`,
              isHeic,
            };
          });
          if (fromPaste) {
            toast(`📋 ${nextItems.length} gambar ditempel!`);
          }
          return [...prev, ...nextItems];
        });
      }
    },
    [toast]
  );

  // Close on Escape key when idle (not analyzing or saving)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'analyzing' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, isSaving, onClose]);

  // Clipboard paste listener — ONLY active when phase === 'select' (component only mounts when open === true)
  useEffect(() => {
    if (phase !== 'select') return;

    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items || items.length === 0) return;

      const pastedImages: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) pastedImages.push(f);
        }
      }

      // Only intercept paste when clipboard actually contains image data
      if (pastedImages.length > 0) {
        event.preventDefault();
        addIncomingFiles(pastedImages, true);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [phase, addIncomingFiles]);

  const removeQueuedImage = (id: string) => {
    setQueuedImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const applyScanResultToPreview = useCallback((result: DuolingoScanResult) => {
    setScanResult(result);
    const initialNew = new Set<string>();
    const initialReset = new Set<string>();
    for (const w of result.words || []) {
      const key = w.word.toLowerCase();
      if (!w.alreadyExists && w.autoSelected) {
        initialNew.add(key);
      }
      if (w.alreadyExists && w.fromMistake && w.existingCardId) {
        initialReset.add(w.existingCardId);
      }
    }
    setSelectedNewKeys(initialNew);
    setResetExistingIds(initialReset);
    setShowOptionalWords(false);
    setPhase('preview');
  }, []);

  const handleAnalyzeJsonPaste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jsonText.trim() || jsonChecking) return;
    setErrorMsg('');
    setJsonChecking(true);

    try {
      const res = await fetch('/api/duolingo/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          precomputedJson: jsonText,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as DuolingoScanResult & {
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(
          data.error || 'Format JSON belum valid. Cek kembali hasil copy-paste.'
        );
        return;
      }
      applyScanResultToPreview(data);
    } catch {
      setErrorMsg('Gagal menghubungi server. Coba lagi sebentar.');
    } finally {
      setJsonChecking(false);
    }
  };

  const handleReadClipboardForJson = async () => {
    setErrorMsg('');
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        toast('Clipboard sedang kosong.');
        return;
      }
      setJsonText(clip);
      toast('📋 Teks ditempel dari clipboard!');
    } catch {
      toast('Tempel manual pakai Ctrl+V atau tahan lalu Tempel di kotak teks.');
    }
  };

  const handleAnalyze = async () => {
    if (!queuedPdf && queuedImages.length === 0) return;
    setErrorMsg('');
    setPhase('analyzing');
    setProgressText('Menyiapkan layar Duolingo...');
    setProgressSub('');

    try {
      const imageBatchItems: AnalyzeBatchFile[] = [];
      let nativePdfPayload: AnalyzeBatchFile | null = null;
      const hasPdf = Boolean(queuedPdf);
      const hasImages = queuedImages.length > 0;
      const overallSourceType: DuolingoSourceType =
        hasPdf && hasImages ? 'mixed' : hasPdf ? 'pdf' : 'images';

      // 1. Compress queued images on client
      if (queuedImages.length > 0) {
        for (let i = 0; i < queuedImages.length; i += 1) {
          setProgressText(`Menyiapkan gambar (${i + 1}/${queuedImages.length})...`);
          const compressed = await compressImageFile(queuedImages[i].file);
          imageBatchItems.push({
            dataBase64: compressed.dataBase64,
            mimeType: compressed.mimeType,
          });
        }
      }

      // 2. Prepare PDF (native if <= 2.8 MB, or compressed pages if > 2.8 MB)
      if (queuedPdf) {
        if (queuedPdf.size <= NATIVE_PDF_MAX_BYTES) {
          setProgressText('Menyiapkan file PDF...');
          const pdfData = await readPdfAsBase64(queuedPdf);
          nativePdfPayload = {
            dataBase64: pdfData.dataBase64,
            mimeType: pdfData.mimeType,
          };
        } else {
          setProgressText('PDF berukuran besar — membagi halaman otomatis...');
          const { pages, originalTotalPages } = await renderPdfToCompressedPages(
            queuedPdf,
            (page, total) => {
              setProgressSub(`Memproses halaman ${page} dari ${total}`);
            }
          );
          if (originalTotalPages > pages.length) {
            toast(
              `PDF berisi ${originalTotalPages} halaman — ${pages.length} halaman pertama diproses.`,
              4000
            );
          }
          for (const p of pages) {
            imageBatchItems.push({
              dataBase64: p.dataBase64,
              mimeType: p.mimeType,
            });
          }
        }
      }

      // 3. Build request batches (native PDF gets its own call; images batched by max 6 OR <= 3.5M chars)
      const requestBatches: Array<{
        files: AnalyzeBatchFile[];
        sourceType: DuolingoSourceType;
      }> = [];

      if (nativePdfPayload) {
        requestBatches.push({
          files: [nativePdfPayload],
          sourceType: 'pdf',
        });
      }

      if (imageBatchItems.length > 0) {
        const imgBatches = buildAnalyzeBatches(imageBatchItems);
        for (const batch of imgBatches) {
          requestBatches.push({
            files: batch,
            sourceType: hasPdf && !hasImages ? 'pdf' : 'images',
          });
        }
      }

      // 4. Send sequentially to /api/duolingo/analyze
      const results: DuolingoScanResult[] = [];
      for (let b = 0; b < requestBatches.length; b += 1) {
        const batch = requestBatches[b];
        if (requestBatches.length > 1) {
          setProgressText(
            `Membaca layar Duolingo (Bagian ${b + 1}/${requestBatches.length})...`
          );
          setProgressSub('Menangkap kesalahan & menyaring kosakata baru...');
        } else {
          setProgressText('Membaca layar Duolingo...');
          setProgressSub('Menangkap kesalahan & menyaring kosakata baru...');
        }

        const res = await fetch('/api/duolingo/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: batch.files,
            sourceType: batch.sourceType,
            pageCount: batch.files.length,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as DuolingoScanResult & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            data.error || 'Gagal membaca layar Duolingo. Silakan coba lagi.'
          );
        }
        results.push(data);
      }

      const merged =
        results.length === 1
          ? { ...results[0], sourceType: overallSourceType }
          : mergeDuolingoScanResults(results, overallSourceType);

      applyScanResultToPreview(merged);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kendala saat menganalisis layar. Coba lagi ya.';
      setErrorMsg(msg);
      setPhase('select');
    }
  };

  const primaryNewWords = useMemo(
    () =>
      (scanResult?.words || []).filter(
        (w) => !w.alreadyExists && w.autoSelected
      ),
    [scanResult]
  );

  const optionalNewWords = useMemo(
    () =>
      (scanResult?.words || []).filter(
        (w) => !w.alreadyExists && !w.autoSelected
      ),
    [scanResult]
  );

  const existingWords = useMemo(
    () => (scanResult?.words || []).filter((w) => Boolean(w.alreadyExists)),
    [scanResult]
  );

  const toggleNewWord = (wordKey: string) => {
    setSelectedNewKeys((prev) => {
      const next = new Set(prev);
      if (next.has(wordKey)) next.delete(wordKey);
      else next.add(wordKey);
      return next;
    });
  };

  const toggleResetCard = (cardId: string) => {
    setResetExistingIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleSave = async (startNow: boolean) => {
    if (!scanResult || isSaving) return;
    setIsSaving(true);

    try {
      const chosenNewWords = (scanResult.words || []).filter(
        (w) => !w.alreadyExists && selectedNewKeys.has(w.word.toLowerCase())
      );
      const chosenResetWords = existingWords
        .filter(
          (w) => w.existingCardId && resetExistingIds.has(w.existingCardId)
        )
        .map((w) => ({
          cardId: w.existingCardId!,
          word: w.word,
          meaning: w.meaning,
          fromMistake: w.fromMistake,
        }));

      const res = await fetch('/api/duolingo/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: todayDateString(),
          sourceType: scanResult.sourceType,
          pageCount: scanResult.pageCount,
          summaryTitle: scanResult.summaryTitle,
          activitySummary: scanResult.activitySummary,
          estimatedLevel: scanResult.estimatedLevel,
          topics: scanResult.topics,
          patterns: scanResult.patterns,
          mistakes: scanResult.mistakesDetected,
          selectedWords: chosenNewWords,
          resetCardIds: chosenResetWords.map((w) => w.cardId),
          resetWords: chosenResetWords,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan hasil analisis.');
        setIsSaving(false);
        return;
      }

      onSaved({
        logId: String(data.log?.id || ''),
        startNow,
        savedCount: Number(data.savedCount) || 0,
        resetCount: Number(data.resetCount) || 0,
      });
    } catch {
      toast('Gagal menghubungi server. Coba lagi sebentar.');
      setIsSaving(false);
    }
  };

  const manualLineCount = useMemo(
    () =>
      manualText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean).length,
    [manualText]
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualLineCount === 0 || manualSaving) return;
    setManualSaving(true);
    try {
      const res = await fetch('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk',
          targetLang: profile.target_lang,
          text: manualText,
          unit: 'Duolingo',
          useAI: true,
          date: todayDateString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || 'Gagal menyimpan kata.');
        return;
      }
      if (data.added > 0) {
        playSoundFx('correct');
        toast(`✅ ${data.added} kata disimpan & siap diulang!`);
        onClose();
        onFallbackManualSaved?.();
      } else if (data.skipped?.length) {
        toast(`Kata sudah ada di daftarmu: ${data.skipped.join(', ')}`);
      }
    } catch {
      toast('Gagal menghubungi server.');
    } finally {
      setManualSaving(false);
    }
  };

  const totalSelectedCount = selectedNewKeys.size + resetExistingIds.size;
  const totalQueuedCount = queuedImages.length + (queuedPdf ? 1 : 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4 animate-fade-in"
      onClick={() => {
        if (phase !== 'analyzing' && !isSaving) onClose();
      }}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-duo-line bg-duo-card shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-duo-line px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-duo-blue/15 text-duo-blue">
              <Camera className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-black text-duo-text">
                {phase === 'manual'
                  ? 'Ketik Kata Manual'
                  : phase === 'json'
                    ? 'Tempel Hasil Chat AI (Instan)'
                    : phase === 'preview'
                      ? 'Hasil Analisis Duolingo'
                      : 'Setor SS / PDF Duolingo'}
              </h2>
              {phase === 'select' && (
                <p className="text-[11px] text-duo-muted">
                  Kirim banyak SS sekaligus, 1 PDF rekap, atau tempel pakai Ctrl+V.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={phase === 'analyzing' || isSaving}
            onClick={onClose}
            className="rounded-xl p-1.5 text-duo-muted transition hover:bg-duo-card-sub hover:text-duo-text disabled:opacity-40"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* FASE 1: SELECT */}
          {phase === 'select' && (
            <div className="space-y-4">
              {errorMsg && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-duo-red/40 bg-duo-red/10 p-3.5 text-xs text-duo-text">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-duo-red" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = Array.from(e.dataTransfer.files || []);
                  addIncomingFiles(dropped);
                }}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? 'border-duo-green bg-duo-green/10'
                    : 'border-duo-line bg-duo-card-sub hover:border-duo-blue/70'
                }`}
              >
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-duo-blue/15 text-duo-blue">
                  <Upload className="h-6 w-6" />
                </div>
                <div className="mt-3 text-sm font-black text-duo-text">
                  Pilih Screenshot atau File PDF
                </div>
                <p className="mt-1 text-xs text-duo-muted">
                  Bisa pilih 1–20 gambar sekaligus dari galeri, 1 PDF rekap, atau langsung{' '}
                  <span className="font-bold text-duo-text">Ctrl+V</span> di laptop.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,.heic,.heif"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []);
                    addIncomingFiles(picked);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* Queued PDF chip */}
              {queuedPdf && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-duo-blue/40 bg-duo-blue/10 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="h-5 w-5 shrink-0 text-duo-blue" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-extrabold text-duo-text">
                        {queuedPdf.name}
                      </div>
                      <div className="text-[11px] text-duo-muted">
                        {formatMb(queuedPdf.size)}
                        {queuedPdf.size > NATIVE_PDF_MAX_BYTES
                          ? ' · PDF besar, otomatis dibagi per halaman'
                          : ' · Siap dibaca langsung'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQueuedPdf(null)}
                    className="rounded-lg p-1 text-duo-muted hover:bg-duo-card hover:text-duo-red"
                    aria-label="Hapus PDF"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Queued Images Strip */}
              {queuedImages.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-duo-muted">
                    <span>
                      {queuedImages.length} / {MAX_IMAGES} screenshot dipilih
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearPreviews(queuedImages);
                        setQueuedImages([]);
                      }}
                      className="text-duo-red hover:underline"
                    >
                      Hapus semua
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                    {queuedImages.map((item) => (
                      <div
                        key={item.id}
                        className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-duo-line bg-duo-bg"
                      >
                        {item.previewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-[10px] font-bold text-duo-muted">
                            <ImageIcon className="mb-1 h-4 w-4 text-duo-blue" />
                            <span>{item.isHeic ? 'HEIC' : 'IMG'}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => removeQueuedImage(item.id)}
                          className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white transition hover:bg-duo-red"
                          aria-label="Hapus gambar"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={totalQueuedCount === 0}
                onClick={() => void handleAnalyze()}
                className="duo-btn duo-btn-primary w-full"
              >
                <Sparkles className="h-4 w-4" />
                {queuedPdf && queuedImages.length === 0
                  ? 'Analisis PDF Sekarang'
                  : totalQueuedCount > 0
                    ? `Analisis Sekarang (${queuedImages.length + (queuedPdf ? 1 : 0)} file)`
                    : 'Pilih SS atau PDF di atas'}
              </button>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setPhase('json');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-duo-green hover:underline"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Tempel JSON (Instan)
                </button>
                <span className="text-duo-line">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setPhase('manual');
                  }}
                  className="text-xs font-extrabold text-duo-blue hover:underline"
                >
                  Ketik kata manual →
                </button>
              </div>
            </div>
          )}

          {/* FASE 2: ANALYZING */}
          {phase === 'analyzing' && (
            <div className="py-12 text-center">
              <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-duo-line border-t-duo-green" />
              <div className="text-base font-black text-duo-text">
                {progressText}
              </div>
              {progressSub && (
                <p className="mt-1.5 text-xs text-duo-muted">{progressSub}</p>
              )}
              <p className="mt-4 text-[11px] text-duo-muted">
                Layar XP, streak, atau iklan akan otomatis dilewati.
              </p>
            </div>
          )}

          {/* FASE 3: PREVIEW */}
          {phase === 'preview' && scanResult && (
            <div className="space-y-4">
              {scanResult.isEmptyMaterial ? (
                <div className="rounded-2xl border border-duo-yellow/40 bg-duo-yellow/10 p-6 text-center">
                  <div className="text-4xl">🦉</div>
                  <h3 className="mt-2 text-base font-black text-duo-text">
                    Belum Ada Materi Latihan di Layar Ini
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-duo-muted">
                    {scanResult.emptyReason ||
                      'Layar yang dikirim belum berisi soal atau kosakata Bahasa Inggris.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => resetModalState('select')}
                    className="duo-btn duo-btn-blue mt-4 text-xs"
                  >
                    Pilih SS Lain
                  </button>
                </div>
              ) : (
                <>
                  {/* Blok A: Ringkasan */}
                  <div className="rounded-2xl border border-duo-line bg-duo-card-sub p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-extrabold tracking-wider text-duo-green uppercase">
                        Tadi Kamu Belajar Apa
                      </span>
                      {scanResult.estimatedLevel && (
                        <span className="rounded-full border border-duo-blue/35 bg-duo-blue/12 px-2 py-0.5 text-[10px] font-black text-duo-blue">
                          {scanResult.estimatedLevel}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-black text-duo-text">
                      {scanResult.summaryTitle}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-duo-muted">
                      {scanResult.activitySummary}
                    </p>

                    {scanResult.topics.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {scanResult.topics.slice(0, 4).map((topic) => (
                          <span
                            key={topic}
                            className="rounded-lg border border-duo-line bg-duo-bg px-2 py-0.5 text-[11px] font-bold text-duo-text"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    )}

                    {scanResult.patterns.length > 0 && (
                      <div className="mt-3 space-y-1.5 border-t border-duo-line/70 pt-2.5">
                        {scanResult.patterns.slice(0, 3).map((pat, i) => (
                          <div key={i} className="text-xs">
                            <span className="font-extrabold text-duo-blue">
                              Pola: {pat.pattern}
                            </span>
                            {pat.indoNote && (
                              <span className="text-duo-muted">
                                {' '}
                                — {pat.indoNote}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Blok B: Kesalahan di Duolingo */}
                  {scanResult.mistakesDetected.length > 0 && (
                    <div className="rounded-2xl border border-duo-red/40 bg-duo-red/10 p-4">
                      <div className="text-xs font-black text-duo-red">
                        ⚠️ Kesalahan yang Ketangkap ({scanResult.mistakesDetected.length})
                      </div>
                      <div className="mt-2 space-y-2.5">
                        {scanResult.mistakesDetected.map((m, i) => (
                          <div
                            key={i}
                            className="rounded-xl bg-duo-bg/70 p-2.5 text-xs"
                          >
                            {m.wrongText && (
                              <div className="text-duo-red line-through opacity-85">
                                {m.wrongText}
                              </div>
                            )}
                            {m.correctText && (
                              <div className="font-extrabold text-duo-green">
                                → {m.correctText}
                              </div>
                            )}
                            {m.reason && (
                              <div className="mt-1 text-[11px] text-duo-muted">
                                {m.reason}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Blok C: Pilih Kata & Frasa */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-black text-duo-text">
                        Kata &amp; Frasa Baru ({selectedNewKeys.size} dipilih)
                      </div>
                      <button
                        type="button"
                        onClick={() => resetModalState('select')}
                        className="text-[11px] font-bold text-duo-muted hover:text-duo-text"
                      >
                        Ulang pilih SS
                      </button>
                    </div>

                    {primaryNewWords.length === 0 &&
                    optionalNewWords.length === 0 ? (
                      <div className="rounded-xl border border-duo-line bg-duo-card-sub p-3 text-xs text-duo-muted">
                        Semua kata penting di layar ini sudah ada di daftarmu.
                        Catatan hari ini tetap bisa kamu simpan ke jurnal!
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {primaryNewWords.map((w) => {
                          const key = w.word.toLowerCase();
                          const checked = selectedNewKeys.has(key);
                          return (
                            <label
                              key={key}
                              className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${
                                checked
                                  ? 'border-duo-green/60 bg-duo-green/10'
                                  : 'border-duo-line bg-duo-bg'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleNewWord(key)}
                                className="mt-0.5 h-4 w-4 accent-duo-green"
                              />
                              <div className="min-w-0 flex-1 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-black text-duo-text">
                                    {w.word}
                                  </span>
                                  {w.ipa && (
                                    <span className="font-mono text-[11px] text-duo-blue">
                                      {w.ipa}
                                    </span>
                                  )}
                                  {w.fromMistake && (
                                    <span className="rounded-md bg-duo-red/20 px-1.5 py-0.5 text-[10px] font-extrabold text-duo-red">
                                      Dari salah
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-duo-muted">
                                  = {w.meaning}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* Optional additional new words */}
                    {optionalNewWords.length > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setShowOptionalWords((v) => !v)}
                          className="inline-flex items-center gap-1 text-xs font-extrabold text-duo-blue hover:underline"
                        >
                          {showOptionalWords ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          Lihat {optionalNewWords.length} kata tambahan (opsional)
                        </button>

                        {showOptionalWords && (
                          <div className="mt-2 space-y-1.5">
                            {optionalNewWords.map((w) => {
                              const key = w.word.toLowerCase();
                              const checked = selectedNewKeys.has(key);
                              return (
                                <label
                                  key={key}
                                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 transition ${
                                    checked
                                      ? 'border-duo-green/60 bg-duo-green/10'
                                      : 'border-duo-line bg-duo-bg'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleNewWord(key)}
                                    className="mt-0.5 h-4 w-4 accent-duo-green"
                                  />
                                  <div className="min-w-0 flex-1 text-xs">
                                    <span className="font-bold text-duo-text">
                                      {w.word}
                                    </span>{' '}
                                    <span className="text-duo-muted">
                                      = {w.meaning}
                                    </span>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Existing words with optional "Ulang lagi hari ini" */}
                    {existingWords.length > 0 && (
                      <div className="space-y-1.5 border-t border-duo-line pt-3">
                        <div className="text-[11px] font-extrabold text-duo-muted">
                          Sudah ada di daftarmu ({existingWords.length})
                        </div>
                        {existingWords.map((w) => {
                          const cardId = w.existingCardId || '';
                          const willReset = cardId
                            ? resetExistingIds.has(cardId)
                            : false;
                          return (
                            <div
                              key={w.word.toLowerCase()}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-duo-line bg-duo-card-sub px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-duo-text">
                                  {w.word}
                                </span>
                                <span className="ml-1.5 text-duo-muted">
                                  = {w.meaning}
                                </span>
                                <span className="ml-1.5 rounded-md bg-duo-line/60 px-1.5 py-0.5 text-[10px] font-bold text-duo-muted">
                                  Sudah ada
                                </span>
                                {w.fromMistake && (
                                  <span className="ml-1 rounded-md bg-duo-red/20 px-1.5 py-0.5 text-[10px] font-extrabold text-duo-red">
                                    Salah lagi
                                  </span>
                                )}
                              </div>
                              {cardId && (
                                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-duo-blue">
                                  <input
                                    type="checkbox"
                                    checked={willReset}
                                    onChange={() => toggleResetCard(cardId)}
                                    className="h-3.5 w-3.5 accent-duo-blue"
                                  />
                                  Ulang hari ini
                                </label>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* FASE 5: INSTANT JSON PASTE (FROM AI CHAT) */}
          {phase === 'json' && (
            <form onSubmit={handleAnalyzeJsonPaste} className="space-y-3">
              {errorMsg && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-duo-red/40 bg-duo-red/10 p-3.5 text-xs text-duo-text">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-duo-red" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-duo-muted">
                  Tempel blok hasil dari chat AI di bawah — langsung dicek duplikat &amp; masuk preview dalam &lt; 1 detik.
                </p>
                <button
                  type="button"
                  onClick={() => void handleReadClipboardForJson()}
                  className="inline-flex items-center gap-1 rounded-lg border border-duo-blue/40 bg-duo-blue/10 px-2.5 py-1 text-[11px] font-extrabold text-duo-blue hover:bg-duo-blue/20"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" /> Tempel dari Clipboard
                </button>
              </div>

              <textarea
                rows={7}
                autoFocus
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder={'Tempel JSON hasil analisis di sini...\n{\n  "summaryTitle": "Past Tense & Jadwal Kantor",\n  "words": [...]\n}'}
                className="duo-input min-h-[168px] font-mono text-xs"
              />

              <button
                type="submit"
                disabled={!jsonText.trim() || jsonChecking}
                className="duo-btn duo-btn-primary w-full"
              >
                <Sparkles className="h-4 w-4" />
                {jsonChecking ? 'Mengecek daftar katamu...' : 'Buka Preview (Instan)'}
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setPhase('select');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-duo-blue hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Kembali ke Upload SS / PDF
                </button>
              </div>
            </form>
          )}

          {/* FASE 4: MANUAL FALLBACK */}
          {phase === 'manual' && (
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <p className="text-xs text-duo-muted">
                Tulis 1 kata atau frasa Bahasa Inggris per baris (nggak perlu tulis artinya — AI otomatis lengkapi arti, cara baca, dan contoh kalimat).
              </p>
              <textarea
                rows={4}
                autoFocus
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={'afford\nreluctant\nget used to\nin charge of'}
                className="duo-input min-h-[112px] text-sm"
              />
              <button
                type="submit"
                disabled={manualLineCount === 0 || manualSaving}
                className="duo-btn duo-btn-primary w-full"
              >
                <Sparkles className="h-4 w-4" />
                {manualSaving
                  ? 'Menyimpan & melengkapi arti...'
                  : manualLineCount > 0
                    ? `Simpan ${manualLineCount} Kata`
                    : 'Ketik minimal 1 kata'}
              </button>
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setPhase('select')}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-duo-blue hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Kembali ke Upload SS / PDF
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Sticky Footer for Preview Phase */}
        {phase === 'preview' && scanResult && !scanResult.isEmptyMaterial && (
          <div className="flex flex-col gap-2 border-t border-duo-line bg-duo-card px-5 py-3.5 sm:flex-row">
            {totalSelectedCount > 0 ? (
              <>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave(true)}
                  className="duo-btn duo-btn-primary flex-1 text-sm"
                >
                  <Check className="h-4 w-4" />
                  {isSaving
                    ? 'Menyimpan...'
                    : `Simpan & Latih Sekarang (${totalSelectedCount})`}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave(false)}
                  className="duo-btn duo-btn-ghost text-sm sm:min-w-[140px]"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Saja'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave(false)}
                className="duo-btn duo-btn-primary w-full text-sm"
              >
                <Check className="h-4 w-4" />
                {isSaving ? 'Menyimpan...' : 'Simpan Catatan ke Jurnal'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
