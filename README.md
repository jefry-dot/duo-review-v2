# 🦉 Duo-Review V2

Aplikasi belajar Bahasa Inggris & persiapan TOEFL ITP/iBT berbasis **Next.js 16 (App Router + PWA) + React 19 + Supabase + Tailwind CSS + Gemini AI (`@google/genai`)** yang dirancang khusus untuk pembelajar Indonesia (dengan fokus perbaikan *L1 interference* Indonesia → Inggris).

## ✨ Fitur Utama

- **🏠 Today Hub & Core Loop (`/home`)**
  - **Quick Onboarding 30 Detik**: pilih jalur (`Practical & Workplace`, `TOEFL Mastery`, atau `All-in-One`), level CEFR (`A1–C1`), target skor/tanggal, dan 1-klik pasang **Starter Deck** (`Oxford Core`, `TOEFL AWL`, `Phrasal Verbs` — 0 kuota AI).
  - **3-Slot Daily Mission + Earned Rest Day**: Review SM-2, 1 Drill Terfokus, dan 1 Output Aktif dengan perlindungan streak otomatis.
  - **Exam & English Readiness Index**: kalkulasi kesiapan deterministik (0 AI call) dari retensi memori, progres kurikulum, akurasi 7 hari, dan konsistensi.
- **🧠 SM-2 Spaced Repetition (`/review`)**
  - Penjadwalan adaptif SuperMemo SM-2 dengan **Bank Soal Cache (`question_bank`)**, **Memory Decay Radar**, **5-Minute Rescue Mode** (12 kartu prioritas), **Soft Reschedule**, dan **Keyboard Shortcuts** (`1–4`, `Enter`, `R`).
- **🎓 4-Step Guided Study Room (`/learn`)**
  - **Track A (Practical & Workplace English)**: 8 modul terkurasi (Indo L1 Fix, Grammar Inti, Workplace Emails, Standup/Meetings, STAR Interview, Natural Fluency).
  - **Track B (TOEFL Mastery)**: 12 modul inti TOEFL + **Adaptive Placement Test** (10 soal) + **Personal AI Advisor** + **Lesson Checkpoints** tersinkron lintas perangkat.
- **🎯 TOEFL Command Center (`/toefl`)**
  - **Adaptive Mini Mock (12 Soal · 15 Menit)** dengan estimasi skor ITP (`310–677`) / iBT (`0–120`) dan deteksi 3 sub-skill terlemah.
  - Simulasi *Structure*, *Error Recognition `[A-D]`*, *Academic Vocab*, **Desktop Split-Screen Long Reading**, **Audio-Only Multi-Speaker Listening + Note-Taking + IndexedDB Cache**, dan **TOEFL Writing Lab** (rubrik 0–5 + Mistake-to-SM2 + Native Band-5 Rewrite).
- **🎙️ Speaking Studio & Live Voice Tutor (`/speaking`)**
  - **Shadowing Lab** (IPA + TTS + Mistake-to-SM2).
  - **Spontaneous Speaking / TOEFL iBT (15s → 45s)** dengan evaluasi audio langsung, koreksi pelafalan/grammar, dan kartu rekomendasi SM-2.
  - **Live Voice Tutor (`useGeminiLiveSession`)**: panggilan suara 2 arah real-time via server-minted Ephemeral Token dengan **Auto VAD / Push-to-Talk**, **RMS Mic-Level Meter**, 5 skenario roleplay, dan **Post-Call Debrief** ke `/coach`.
- **📖 Contextual Micro-Reader & Sentence Mining (`/reader`)**
  - Bacaan kurasi A2–C1 + mode **Tempel Teks** (tersimpan di `reading_passages`), highlight otomatis status kartu SM-2, kamus kontekstual cache-first (`dictionary_cache`), dan 1-klik simpan kata + kalimat asli ke `/vocab`.
- **📚 Manajemen Kosakata (`/vocab`), 💬 Coach AI (`/coach`), & 📊 Statistik (`/stats`)**
  - Filter status SM-2 & **Mistake Bank**, AI Enrich + IPA, **Import CSV V1 dengan Dry-Run Preview**, riwayat chat Coach AI persisten, dan pelacak pola kesalahan berulang (`error_patterns`).

## 🧱 Tech Stack

- **Framework**: Next.js `16.5.1` (App Router, `src/proxy.ts`, Turbopack, Cache Components)
- **UI**: React `19.3.1`, TypeScript, Tailwind CSS `4`, `lucide-react`
- **Backend & Database**: Supabase (Auth, PostgreSQL, Row Level Security, `@supabase/ssr`)
- **AI SDK**: `@google/genai` (dengan multi-key rotation + fallback opsional Groq)

## 📁 Struktur Proyek

```text
.
├── public/                     # Aset statis, manifest PWA, ikon, dan service worker
├── src/
│   ├── app/
│   │   ├── (app)/              # Halaman terproteksi (/home, /review, /learn, /toefl, /speaking, /reader, /coach, /vocab, /stats, /settings)
│   │   ├── api/                # Next.js Route Handlers (AI, review, home, reader, toefl, vocab, stats, checkpoints)
│   │   └── login/              # Halaman autentikasi Supabase
│   ├── components/             # Komponen UI modular (layout, learn, reader, review, speaking, toefl, vocab)
│   ├── hooks/                  # Custom React hooks (useGeminiLiveSession)
│   ├── lib/                    # Utilitas SM-2, AI router/prompts, kurikulum, missions, readiness, Supabase client/server
│   ├── types/                  # Tipe TypeScript & helper tanggal/durasi
│   └── proxy.ts                # Auth session refresh & proteksi rute (Next.js 16)
├── supabase/
│   ├── schema.sql              # Skema lengkap terbaru (untuk instalasi database baru)
│   └── migrations/             # Migrasi inkremental (Fase 1, Fase 2, Fase 3)
├── .env.local.example          # Template environment variables
└── next.config.ts              # Konfigurasi Next.js
```

## 🚀 Setup Cepat (Lokal & Vercel)

### 1. Siapkan Database Supabase
1. Buat project baru di [supabase.com](https://supabase.com).
2. Untuk **instalasi baru**, jalankan seluruh isi [`supabase/schema.sql`](./supabase/schema.sql) di **Supabase SQL Editor**.
3. Untuk **upgrade dari database lama**, jalankan file migrasi secara berurutan di [`supabase/migrations/`](./supabase/migrations/):
   - `20261214_fase1_core_loop.sql`
   - `20261214_fase2_checkpoints.sql`
   - `20261214_fase3_reader.sql`

### 2. Konfigurasi Environment Variables
Salin `.env.local.example` menjadi `.env.local` lalu isi nilai credential:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
GEMINI_API_KEYS=AIzaSyKey1,AIzaSyKey2
GROQ_API_KEYS=gsk_optional_fallback
# Opsional: aktifkan kembali mode multi-bahasa (default: false / English-First)
# NEXT_PUBLIC_ENABLE_MULTILANG=false
```

### 3. Jalankan Secara Lokal

```bash
npm install
npm run dev
```

### 4. Script Tersedia

```bash
npm run dev      # Jalankan dev server Next.js
npm run lint     # Jalankan ESLint
npm run build    # Build produksi Next.js
npm run start    # Jalankan server produksi
```

### 5. Deploy ke Vercel
Import repository ini di [vercel.com](https://vercel.com), tambahkan Environment Variables di atas, lalu deploy untuk mendapatkan HTTPS otomatis (dibutuhkan untuk PWA dan akses mikrofon di perangkat mobile).

## 📄 Lisensi

Proyek ini menggunakan lisensi [MIT](./LICENSE).
