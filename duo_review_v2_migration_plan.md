# 🚀 Master Plan & Panduan Migrasi: Duo-Review V2
**Migrasi & Upgrade: Google Apps Script + Sheets → Next.js (App Router + PWA) + Supabase + Vercel + Gemini AI (`@google/genai`)**

> [!IMPORTANT]
> **Peta Direktori Acuan (Terverifikasi):**
> - **Proyek Lama (Sumber Rujukan Logika V1):** `C:\Users\pakpa\.gemini\antigravity\scratch\duo-review`
> - **Proyek Baru (Target Workspace Tab Baru):** `C:\belajarbahasa`
> - **Dokumen Plan Ini:** `C:\belajarbahasa\duo_review_v2_migration_plan.md`

---

### 📋 Prompt Starter (Copy-Paste ke Tab Baru di Workspace `C:\belajarbahasa`)
```text
Baca seluruh master plan di file duo_review_v2_migration_plan.md.
Kita akan membangun Duo-Review V2 dari nol di workspace ini (C:\belajarbahasa) sebagai migrasi & upgrade dari aplikasi V1 di C:\Users\pakpa\.gemini\antigravity\scratch\duo-review.

Aturan wajib sebelum mulai coding:
1. Baca referensi file V1 yang tercantum di Bagian 2 dokumen plan agar logika SM-2, desain Dark Theme, 4-Step Guided Study, dan modul Bahasa Rusia tetap konsisten.
2. Load/baca skill terkait jika tersedia (`supabase`, `supabase-postgres-best-practices`, `gemini-api-dev`, `gemini-live-api-dev`) atau gunakan MCP `gemini_search_docs` sebelum menulis integrasi SDK `@google/genai` dan Gemini Live API.
3. Kerjakan berurutan mulai dari Milestone 1 sampai Milestone 6 (verifikasi build & error di setiap akhir milestone).

Konfirmasi dulu checklist persiapan (Supabase URL/Key, SQL Schema, & API Key) dengan saya, lalu langsung eksekusi Milestone 1 secara tuntas!
```

---

## 1. Visi & Tujuan Migrasi (Mengatasi Batasan V1)

**Duo-Review V1** (Google Apps Script) sudah punya fondasi belajar yang solid, tetapi terhambat 4 batasan platform:
1. **Iframe Sandbox GAS memblokir Mikrofon** di banyak browser HP/Safari dan tidak mendukung WebSocket (tidak bisa *Speaking*, *Pronunciation Eval*, & *Live Voice AI*).
2. **Latency Google Sheets lambat** (2–5 detik/aksi) dan single-token login (HP ↔ Laptop saling menendang sesi, waktu belajar tidak sinkron).
3. **Kosakata multi-bahasa bercampur** karena tab `Vocab_<username>` V1 tidak punya pemisah kolom `target_lang`.
4. **Web Speech API browser robotik** (1 suara datar, dialog TOEFL Listening Man vs Woman tidak terasa nyata, dan di V1 transkrip dialog masih tampil di layar).

**Target Duo-Review V2:**
Aplikasi web modern (**Mobile PWA Installable + Desktop Sidebar 1 Layar 1 Fokus**, 100% *free-tier friendly*) yang membawa pembelajar Indonesia dari:
1. **Fondasi Kosakata & Grammar** (SM-2 adaptif + 4-Step Guided Study Room),
2. **Persiapan TOEFL ITP & iBT Lengkap** (*Structure, Error Recognition, Long Reading Split-Screen, Audio-Only Multi-Speaker Listening + Note-Taking, Exam Countdown Timer, Writing Lab, Estimasi Skor*),
3. **Lancar Ngomong (*Speaking Fluency*)** (*IPA Phonetics, Shadowing Lab, Audio Pronunciation & Grammar Evaluator, hingga Real-Time Voice Call Tutor*),
4. **Multi-Bahasa Terpisah Rapi** (termasuk **Bahasa Rusia** dengan Kanvas Menulis Cetak/Kursif & Kuis 33 Huruf yang muncul otomatis saat `target_lang === 'Russian'`).

---

## 2. Peta File Acuan dari Proyek Lama (V1)

Agent di tab baru **wajib merujuk** file-file di `C:\Users\pakpa\.gemini\antigravity\scratch\duo-review\` berikut agar logika inti tidak melenceng:

| File V1 (`...\scratch\duo-review\`) | Logika / Aset yang Harus Diporting ke V2 | Target di V2 |
| :--- | :--- | :--- |
| `SpacedRepetition.gs` | Rumus `calculateSM2`, `getIntervalPreview`, `getStageType` (`mc_meaning`, `assemble`, `listen`, `cloze`, `translate`), `normText_`, `levenshteinDistance_` | `src/lib/sm2.ts` |
| `Config.gs` | Struktur 16 kolom `VOCAB_HEADERS` (untuk fitur Import CSV V1) & pola **Multi-Key Gemini Rotation + Groq Fallback** (`GEMINI_API_KEYS`, `GROQ_API_KEYS`) | `src/lib/csv-import.ts` & `src/lib/ai/router.ts` |
| `ReviewService.gs` | Alur `getOrGenerateQuestions_`, `localFallbackQuestion_` (cadangan 0 kuota jika AI sibuk), & `checkUserAnswer` | `src/app/api/review/*` |
| `AiService.gs` | Struktur prompt & JSON schema untuk Guided Lesson, Personal AI Advisor, TOEFL Drill, Grading, dan Coach Chat | `src/lib/ai/prompts.ts` |
| `Script.html` | Data `RUSSIAN_STEPS` (6 tahap + 33 huruf), `TOEFL_MODULES`, `isAnswerMatch()` (anti *false positive*), Word Bank tap/drag, Web Audio FX, & logika Kanvas Menulis Cyrillic | `src/lib/curriculum/*`, `src/lib/answer-matcher.ts`, & komponen UI |
| `Style.html` & `Index.html` | Palet warna Dark Duolingo (`#131f24` bg, `#1c2b33` card, `#58cc02` green, `#1cb0f6` blue, `#ffc800` yellow, `#ff4b4b` red), Desktop Sidebar Permanen, Mobile tombol **`☰` Strip 3 Slide-Out Drawer**, serta font pembahasan soal besar (`16px–17px`, `line-height: 1.65`) | `src/app/globals.css` & `src/components/layout/*` |

---

## 3. Tech Stack Resmi & Peta Model AI Terbaru

### A. Core Stack (100% Free-Tier Friendly)
| Layer | Teknologi | Keterangan |
| :--- | :--- | :--- |
| **Framework** | **Next.js (App Router) + TypeScript** | Frontend + API Routes server-side aman (API Key tidak pernah terekspos ke browser). |
| **UI & Styling** | **Tailwind CSS** + `lucide-react` | Replikasi tema gelap Duo-Review V1, Desktop Split-Screen Reading, & Mobile Strip-3 Drawer. |
| **Mobile App** | **PWA (`manifest.json` + Service Worker)** | Bisa di-*Install to Home Screen* di Android/iOS, berjalan tanpa iframe, **izin mikrofon 100% jalan**. |
| **Database & Auth** | **Supabase (PostgreSQL + Supabase Auth + `@supabase/ssr`)** | Multi-device session (HP + Laptop bersamaan), query cepat (<100ms), Row Level Security (RLS). |
| **Hosting** | **Vercel** | Auto-deploy dari GitHub, HTTPS otomatis (syarat wajib mikrofon & PWA). |
| **AI SDK Resmi** | **`@google/genai` (`>= 2.29.1`)** | SDK resmi Google (Interactions API, Audio Multimodal, TTS, dan Live WebSocket API). |
| **AI Fallback** | **Groq API** (`llama-3.3-70b-versatile`) | Cadangan teks/JSON otomatis bila seluruh Gemini API Key mencapai limit harian. |

### B. Peta Model Gemini Wajib

> [!CAUTION]
> **Aturan Keras Pengembangan AI di V2:**
> - **WAJIB** menggunakan `@google/genai` (`>= 2.29.1`). **JANGAN** gunakan `@google/generative-ai` (deprecated).
> - **DILARANG** memakai model lama/pensiun (`gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`).
> - Untuk model `gemini-3.5-*` / `gemini-3.8-*`, **hindari** parameter deprecated (`temperature`, `top_p`, `top_k`) bila ditolak oleh model pada endpoint Interactions/GenerateContent — selalu baca skill `gemini-api-dev` / MCP `gemini-api-docs` terlebih dahulu.

| Kebutuhan Fitur Duo-Review V2 | Model Resmi | Catatan Implementasi |
| :--- | :--- | :--- |
| **Guided Lesson, TOEFL Generator, Grading, Writing Lab, Coach AI, & Audio Pronunciation Eval** | **`gemini-3.8-flash`** (fallback: **`gemini-3.5-flash-lite`**) | Gunakan `client.interactions.create(...)` atau *Structured JSON Output* + multi-key rotation (`GEMINI_API_KEYS`). |
| **Tugas Cepat & Volume Tinggi (Enrich Vocab + IPA, Quick Hints)** | **`gemini-3.5-flash-lite`** / **`gemini-3.1-flash-lite`** | Hemat kuota dan respon super cepat. |
| **Audio Listening TOEFL (2 Suara Man & Woman) & Contoh Kalimat** | **`gemini-3.8-flash-tts`** / **`gemini-3.8-flash-lite-tts`** | Mendukung *multi-speaker dialogue* + simpan hasil audio/cache di client IndexedDB atau Supabase Storage agar tidak generate ulang saat tombol *Play* diklik berkali-kali. |
| **Transkripsi Verbatim (Deteksi *filler words* & salah ucap kata)** | **`gemini-3.5-transcribe`** / **`gemini-3.5-transcribe-live`** | Mode `verbatim` menampilkan kata terpotong atau *um/uh* secara akurat. |
| **Real-Time Voice Tutor (Teleponan 2 Arah)** | **`gemini-3.8-live`** | Browser connect WebSocket langsung (`16kHz PCM` input, `24kHz PCM` output) memakai **Ephemeral Token** dari endpoint server `/api/ai/live-token`. |

---

## 4. Arsitektur Sistem V2

```mermaid
flowchart TB
    subgraph Client["Client: Browser Desktop & Mobile PWA (Next.js)"]
        UI["Dark UI: Desktop Sidebar + Mobile Strip-3 Drawer"]
        AudioIn["Mic Input: MediaRecorder + 16kHz PCM AudioWorklet"]
        AudioOut["Audio Output: Multi-Speaker TTS + 24kHz Live Player"]
    end

    subgraph Server["Next.js App Router API (Vercel)"]
        Auth["Supabase Auth SSR Session Guard"]
        AiRouter["Multi-Key AI Router (@google/genai + Groq Fallback)"]
        TokenMint["Ephemeral Token API (/api/ai/live-token)"]
        CoreApi["SM-2 Engine, Vocab + CSV Importer, TOEFL & Timer API"]
    end

    subgraph Data["Supabase (PostgreSQL + Auth)"]
        DB["profiles, vocab_cards, question_bank, review_logs, study_sessions, toefl_attempts, module_progress, coach_messages"]
    end

    subgraph GoogleAI["Google Gemini API"]
        Flash["gemini-3.8-flash / 3.5-flash-lite"]
        TTS["gemini-3.8-flash-tts"]
        Transcribe["gemini-3.5-transcribe"]
        Live["gemini-3.8-live (Bidirectional Voice WebSocket)"]
    end

    UI --> Auth
    AudioIn --> AiRouter
    Auth --> CoreApi
    Auth --> AiRouter
    Auth --> TokenMint
    CoreApi --> DB
    AiRouter --> Flash
    AiRouter --> TTS
    AiRouter --> Transcribe
    TokenMint --> Live
    AudioIn -. "Direct WebSocket via Ephemeral Token" .-> Live
    Live -. "Real-Time Voice + Input/Output Transcript" .-> AudioOut
```

---

## 5. Skema Database PostgreSQL Lengkap (Supabase `schema.sql`)

Skema ini sudah dilengkapi **Auto-Profile Trigger** saat pendaftaran akun baru, **Atomic Study Timer RPC** (anti bentrok HP vs Laptop), pemisah bahasa `target_lang`, dan RLS penuh.

```sql
-- =====================================================================
-- DUO-REVIEW V2 DATABASE SCHEMA (SUPABASE / POSTGRESQL)
-- =====================================================================

-- 1. Profil Pengguna & Target Belajar
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  target_lang text not null default 'English',
  native_lang text not null default 'Indonesian',
  cefr_level text not null default 'B1', -- A1, A2, B1, B2, C1
  toefl_track text not null default 'ITP', -- ITP atau IBT
  daily_goal_minutes integer not null default 30,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trigger otomatis membuat baris profile setiap kali user baru daftar di Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  base_username text;
begin
  base_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 4)
  );

  insert into public.profiles (id, username, target_lang, native_lang, toefl_track)
  values (
    new.id,
    lower(regexp_replace(base_username, '[^a-zA-Z0-9_.-]', '_', 'g')),
    coalesce(nullif(new.raw_user_meta_data ->> 'target_lang', ''), 'English'),
    coalesce(nullif(new.raw_user_meta_data ->> 'native_lang', ''), 'Indonesian'),
    coalesce(nullif(new.raw_user_meta_data ->> 'toefl_track', ''), 'ITP')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Kartu Kosakata (TERPISAH PER BAHASA via target_lang)
create table public.vocab_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null default 'English',
  word text not null,
  meaning text not null,
  ipa_phonetics text not null default '', -- Contoh: "/ɪnˈev.ɪ.tə.bəl/"
  example text not null default '',
  example_translation text not null default '',
  unit text not null default '',
  notes text not null default '',
  -- Kolom SM-2 Spaced Repetition
  reps integer not null default 0,
  ef numeric(4,2) not null default 2.50,
  interval_days integer not null default 0,
  due_date date not null default current_date,
  last_review date,
  lapses integer not null default 0,
  total_reviews integer not null default 0,
  correct_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, target_lang, word)
);

-- 3. Bank Soal Cache (Hemat Kuota AI)
create table public.question_bank (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid references public.vocab_cards(id) on delete cascade,
  target_lang text not null,
  q_type text not null, -- mc_meaning, assemble, listen, cloze, translate
  prompt text not null default '',
  audio_text text not null default '',
  sentence text not null default '',
  hint text not null default '',
  options_json jsonb not null default '[]'::jsonb,
  tokens_json jsonb not null default '[]'::jsonb,
  answer text not null,
  explanation text not null default '',
  times_used integer not null default 1,
  created_at timestamptz not null default now()
);

-- 4. Log Review SM-2 (Streak & Akurasi 7 Hari)
create table public.review_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid references public.vocab_cards(id) on delete set null,
  target_lang text not null,
  word text not null,
  q_type text not null,
  is_correct boolean not null,
  grade integer not null, -- 1, 3, 4, 5
  interval_after integer not null,
  reviewed_at timestamptz not null default now(),
  review_date date not null default current_date
);

-- 5. Sinkronisasi Waktu Belajar Harian (Lintas HP & Laptop)
create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  study_date date not null default current_date,
  active_seconds integer not null default 0,
  updated_at timestamptz not null default now(),
  unique(user_id, study_date)
);

-- RPC Atomic Increment agar HP & Laptop tidak saling menimpa waktu belajar
create or replace function public.increment_study_seconds(p_date date, p_delta integer)
returns integer
language plpgsql
security invoker
as $$
declare
  new_total integer;
begin
  insert into public.study_sessions (user_id, study_date, active_seconds, updated_at)
  values (auth.uid(), p_date, greatest(0, p_delta), now())
  on conflict (user_id, study_date)
  do update set
    active_seconds = public.study_sessions.active_seconds + greatest(0, p_delta),
    updated_at = now()
  returning active_seconds into new_total;

  return new_total;
end;
$$;

-- 6. Riwayat Skor & Analisis Kelemahan TOEFL / Speaking / Writing
create table public.toefl_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null default 'English',
  section text not null, -- structure, error, vocab, reading, listening, writing, speaking, shadowing, mock_itp, mock_ibt
  topic_tag text not null default '',
  total_questions integer not null default 0,
  correct_count integer not null default 0,
  score_percent numeric(5,2),
  estimated_score integer, -- Misal 310-677 (ITP) atau 0-30/0-120 (iBT)
  time_spent_seconds integer not null default 0,
  ai_feedback_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 7. Progres Modul & Placement Test
create table public.module_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null,
  module_id text not null,
  completed boolean not null default false,
  quiz_passed boolean not null default false,
  best_score integer not null default 0,
  updated_at timestamptz not null default now(),
  unique(user_id, target_lang, module_id)
);

-- 8. Riwayat Chat Coach AI Persisten
create table public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_lang text not null,
  role text not null check (role in ('user', 'assistant')),
  content_json jsonb not null,
  created_at timestamptz not null default now()
);

-- Index Performa Query
create index idx_vocab_user_lang_due on public.vocab_cards(user_id, target_lang, due_date);
create index idx_qbank_user_card on public.question_bank(user_id, card_id);
create index idx_logs_user_lang_date on public.review_logs(user_id, target_lang, review_date);
create index idx_attempts_user_section on public.toefl_attempts(user_id, section, created_at desc);
create index idx_coach_user_lang_time on public.coach_messages(user_id, target_lang, created_at asc);

-- Aktifkan Row Level Security (RLS) pada semua tabel
alter table public.profiles enable row level security;
alter table public.vocab_cards enable row level security;
alter table public.question_bank enable row level security;
alter table public.review_logs enable row level security;
alter table public.study_sessions enable row level security;
alter table public.toefl_attempts enable row level security;
alter table public.module_progress enable row level security;
alter table public.coach_messages enable row level security;

-- Policy RLS: setiap user hanya bisa mengelola datanya sendiri
create policy "own_profile" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own_vocab" on public.vocab_cards for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own_qbank" on public.question_bank for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own_logs" on public.review_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own_study_time" on public.study_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own_toefl_attempts" on public.toefl_attempts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own_module_progress" on public.module_progress for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own_coach_messages" on public.coach_messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

---

## 6. Spesifikasi Import Data V1 (Google Sheets CSV → Supabase)

Agar seluruh kosakata & jadwal SM-2 dari V1 tidak hilang, fitur **📥 Import CSV dari V1** di halaman `/vocab` harus membaca format persis dari `VOCAB_HEADERS` V1 (`Config.gs`):

```text
ID, Word, Meaning, Example, ExampleTranslation, Unit, Notes, Added, Repetitions, EaseFactor, IntervalDays, DueDate, LastReview, Lapses, TotalReviews, CorrectCount
```

**Aturan Mapping CSV V1 → `vocab_cards` V2:**
- User memilih target bahasa saat upload CSV (misal `English` atau `Russian`).
- `Added` → `created_at`, `Repetitions` → `reps`, `EaseFactor` → `ef` (default `2.5`), `IntervalDays` → `interval_days`, `DueDate` → `due_date` (fallback hari ini jika kosong/invalid), `LastReview` → `last_review`, `Lapses` → `lapses`, `TotalReviews` → `total_reviews`, `CorrectCount` → `correct_count`.
- Gunakan `upsert` berdasarkan `(user_id, target_lang, word)` agar aman kalau di-import ulang.

---

## 7. Struktur Folder Proyek Baru (`C:\belajarbahasa\`)

```text
belajarbahasa/
├── duo_review_v2_migration_plan.md    # Blueprint migrasi ini (acuan proyek)
├── public/
│   ├── manifest.json                  # PWA Manifest (Installable di Android/iOS)
│   ├── sw.js                          # Service Worker minimal
│   └── icons/                         # App icons 192x192 & 512x512
├── supabase/
│   └── schema.sql                     # SQL lengkap (Bagian 5)
├── src/
│   ├── app/
│   │   ├── layout.tsx                 # Dark theme (#131f24), PWA meta, Toast & StudyTimerProvider
│   │   ├── page.tsx                   # Redirect -> /review atau /login
│   │   ├── login/page.tsx             # Login & Register (Email + Password + Pilihan Bahasa & Track TOEFL)
│   │   ├── (app)/                     # Shell: Top Header + Desktop Sidebar + Mobile Strip-3 (☰) Drawer
│   │   │   ├── layout.tsx
│   │   │   ├── review/page.tsx        # 🧠 SM-2 Spaced Repetition + Word Bank + Latihan Bebas
│   │   │   ├── learn/page.tsx         # 🎓 4-Step Guided Study Room + Placement Test + Katalog Modul
│   │   │   ├── toefl/page.tsx         # 🎯 TOEFL Command Center (Structure, Error, Reading, Listening, Writing, Timer)
│   │   │   ├── speaking/page.tsx      # 🎙️ Speaking Studio (Shadowing, TOEFL Speaking 15s/45s, Live Voice Call)
│   │   │   ├── russian-write/page.tsx # ✍️ Kanvas Menulis Cyrillic & Kuis Huruf (tampil jika target_lang = Russian)
│   │   │   ├── coach/page.tsx         # 💬 Personal AI Coach (riwayat persisten)
│   │   │   ├── vocab/page.tsx         # 📚 Daftar Kata + Filter + Edit Modal + AI Enrich + Import CSV V1
│   │   │   ├── stats/page.tsx         # 📊 Statistik, Waktu Belajar Sinkron, Grafik Kelemahan & Skor TOEFL
│   │   │   └── settings/page.tsx      # ⚙️ Ganti Bahasa, Target TOEFL (ITP/iBT), Level CEFR, Logout
│   │   └── api/
│   │       ├── ai/guided-lesson/route.ts
│   │       ├── ai/advisor/route.ts
│   │       ├── ai/toefl-drill/route.ts     # Structure, Error [A-D], Vocab, Long Reading, Listening Script
│   │       ├── ai/toefl-writing/route.ts   # Evaluasi esai rubrik TOEFL
│   │       ├── ai/tts/route.ts             # Multi-speaker TTS (gemini-3.8-flash-tts)
│   │       ├── ai/speaking-eval/route.ts   # Audio multimodal evaluator (gemini-3.8-flash + 3.5-transcribe)
│   │       ├── ai/live-token/route.ts      # Buat Ephemeral Token untuk gemini-3.8-live
│   │       ├── ai/coach/route.ts           # Chat Coach AI + simpan coach_messages
│   │       ├── review/session/route.ts     # Ambil due/practice cards + cache question_bank
│   │       ├── review/grade/route.ts       # Grading + update SM-2 + review_logs
│   │       ├── vocab/route.ts              # CRUD + Edit + AI Enrich + CSV Import
│   │       └── study-time/route.ts         # Heartbeat tiap 30 dtk -> increment_study_seconds RPC
│   ├── components/
│   │   ├── layout/                    # Header, SidebarNav, MobileDrawer, StudyTimerChip
│   │   ├── review/                    # WordBankTray, QuestionCard, FeedbackBox (teks pembahasan besar 16-17px!)
│   │   ├── toefl/                     # ExamCountdownTimer, ReadingSplitView, AudioOnlyListeningPlayer, WritingEditor
│   │   ├── speaking/                  # AudioRecorder, ShadowingDrill, LiveVoiceTutorClient
│   │   └── russian/                   # CyrillicCanvas, AlphabetQuiz
│   └── lib/
│       ├── supabase/                  # client.ts, server.ts (@supabase/ssr)
│       ├── sm2.ts                     # Porting SpacedRepetition.gs
│       ├── answer-matcher.ts          # Porting isAnswerMatch() akurat
│       ├── csv-import.ts              # Parser CSV V1
│       ├── ai/router.ts               # Multi-key Gemini (@google/genai) + Groq fallback
│       ├── ai/prompts.ts              # Prompt Guided Study, Advisor, TOEFL, Speaking, Coach
│       └── curriculum/
│           ├── toefl-modules.ts       # 12-15 Modul Inti TOEFL siap pakai
│           └── russian-steps.ts       # Porting RUSSIAN_STEPS & ALL_RUSSIAN_LETTERS dari Script.html
├── .env.local.example
└── package.json
```

---

## 8. Peta Fitur Lengkap V2 (Porting V1 + Upgrade TOEFL & Speaking)

### A. Porting Fitur Inti V1
- **SM-2 Spaced Repetition + Bank Soal Cache:** Mengurangi request AI berulang dan menjaga progres hafalan akurat.
- **Word Bank Tap & Drag + Keyboard Toggle + Audio FX:** Pengalaman latihan aktif mirip Duolingo.
- **4-Step Guided Study Room:** `1. Pilih Materi` → `2. Pahami Materi (Konsep + Rumus + Slide per kata)` → `3. Latihan Soal` → `4. Selesai & Simpan ke Review`.
- **UI & Readability:** Dark mode khas Duo-Review, Desktop Sidebar permanen, Mobile pakai tombol **`☰` Strip 3** (bukan navbar bawah), dan kotak pembahasan soal lega (`16px–17px`).
- **Modul Bahasa Rusia:** 6 Tahap + 33 Huruf + Kanvas Cetak/Kursif + Kuis Huruf (aktif otomatis jika `target_lang === 'Russian'`).

### B. Fitur Baru Khusus **TOEFL Ready (ITP & iBT)**
1. **Placement Test Awal (10 Soal Adaptif):** Deteksi level CEFR (`A1–C1`) & perkiraan skor awal agar materi AI pas dengan kemampuanmu.
2. **Kurikulum Inti 12–15 Modul TOEFL:** *Subject-Verb Agreement, Connectors vs Prepositions, Parallelism, Reduced Clauses, Inversion, Conditionals, Word Form, Uncountable Nouns, Academic Synonyms, Campus Idioms*.
3. **Reading Comprehension Passage Panjang (Desktop Split-Screen):** Bacaan akademik 300–450 kata (3–4 paragraf bernomor) di sisi kiri + 5 soal autentik TOEFL (*Main Idea, Inference, EXCEPT, Reference, Vocab*) di sisi kanan.
4. **Listening Mode *Audio-Only* + Multi-Speaker TTS:**
   - Memakai `gemini-3.8-flash-tts` agar suara *Man* dan *Woman* berbeda natural.
   - **Transkrip disembunyikan saat mengerjakan soal**, diganti kotak *Note-Taking* + kontrol kecepatan (`0.85x / 1.0x / 1.15x`). Tombol `📄 Lihat Transkrip` muncul setelah jawaban dikunci.
5. **Exam Countdown Timer & Tracking Skor (`toefl_attempts`):** Toggle mode berwaktu sesuai standar ujian + estimasi skor (`310–677 ITP` / `0–120 iBT`) dan grafik kelemahan per kategori di Statistik.
6. **TOEFL Writing Lab:** Latihan menulis esai 150–250 kata berwaktu + rubrik penilaian AI + *Native Band-5 Rewrite*.

### C. Fitur Baru Khusus **Bisa Ngomong (*Speaking Studio*)**
1. **IPA Phonetics & Word Stress:** Setiap kosakata Inggris otomatis punya panduan fonetik IPA + tombol audio jernih.
2. **Shadowing Lab:** Putar kalimat contoh → rekam suara menirukan intonasi → evaluasi kejelasan pengucapan per kata.
3. **Spontaneous Speaking / TOEFL iBT Speaking (15 dtk mikir → 45 dtk ngomong):**
   - Rekam via `MediaRecorder` → kirim audio ke `gemini-3.8-flash` (multimodal) + `gemini-3.5-transcribe` (`verbatim`).
   - Output: **Transkrip akurat**, **Daftar salah ucap & filler words**, **Koreksi grammar spontan**, dan **"Natural Native Version"** (bisa langsung didengar & ditiru).
4. **Live Voice Tutor (`gemini-3.8-live`):** Teleponan real-time 2 arah via WebSocket (Ephemeral Token), mendukung mode *Auto VAD* / *Push-to-Talk*, live subtitle, dan skenario roleplay (*Daily Conversation, Job Interview, Review Words Practice*).

---

## 9. Rencana Eksekusi Bertahap (6 Milestone)

| Milestone | Fokus Pekerjaan | Kriteria Selesai (*Definition of Done*) |
| :--- | :--- | :--- |
| **M1: Fondasi, Auth & Layout** | Init Next.js + Tailwind, setup Supabase SSR (`src/proxy.ts` / `middleware.ts`), jalankan `schema.sql`, Login/Register, PWA Manifest, Header + Timer sync (`increment_study_seconds`), Desktop Sidebar & Mobile `☰` Drawer. | Bisa daftar/login di HP & Laptop bersamaan, pindah semua route mulus, waktu belajar tersinkron ke Supabase, `npm run build` lolos. |
| **M2: Core SM-2, Kosakata & Import V1** | Porting `sm2.ts`, `answer-matcher.ts`, & `csv-import.ts`. Bangun `/review` (Word Bank, Ketik, Pilihan Ganda, Sound FX, cache `question_bank`) & `/vocab` (filter, search, **Edit Kata Modal**, AI Enrich + IPA, **Import CSV V1**). | Review & Latihan Bebas berjalan mulus; English vs Russian terpisah total; CSV dari Google Sheets V1 berhasil di-import. |
| **M3: Guided Study, Coach AI & Modul Rusia** | Bangun `/learn` (4-Step Guided Study + Placement Test + 12+ Modul TOEFL), `/coach` (riwayat persisten di `coach_messages`), `/stats`, `/settings`, & `/russian-write` (Kanvas + Kuis Huruf). | Belajar 1 topik dari Konsep → Slide → Kuis → Auto-Save ke Review mulus; chat tidak hilang saat refresh; fitur Rusia muncul hanya saat bahasa = Russian. |
| **M4: TOEFL Command Center** | Bangun `/toefl`: Structure, Error `[A-D]`, **Long Reading Split-Screen**, **Audio-Only Multi-Speaker Listening (`gemini-3.8-flash-tts`) + Note-Taking**, **Countdown Timer**, **Writing Lab**, & update grafik kelemahan di `/stats`. | Simulasi berwaktu berjalan; audio Man & Woman berbeda; transkrip terkunci sebelum menjawab; hasil tersimpan di `toefl_attempts`. |
| **M5: Speaking Studio & Live Voice AI** | Bangun `/speaking`: `MediaRecorder` + **Shadowing Lab**, **Speaking 15s→45s Evaluator** (`gemini-3.8-flash` multimodal + `gemini-3.5-transcribe`), dan **Live Voice Tutor** (`gemini-3.8-live` via `/api/ai/live-token`). | Mikrofon bekerja di browser HTTPS, koreksi pronunciation membaca audio asli user, dan teleponan real-time dengan AI Tutor berjalan lancar. |
| **M6: Polish, QA & Deploy Vercel** | Audit responsif HP/Desktop, error handling jika kuota AI penuh, `npm run build` & typecheck bersih, push ke GitHub, deploy ke **Vercel** + test PWA & Mic di HP asli. | URL HTTPS produksi aktif di Vercel, PWA ter-install di HP, semua fitur utama terverifikasi tanpa error. |

---

## 10. Checklist Persiapan & Perintah Awal (Windows PowerShell)

### Langkah 1: Siapkan Layanan Gratis (~10 Menit)
1. **Supabase:** Buat project baru di https://supabase.com (region `Singapore`) → jalankan SQL di **Bagian 5** pada menu **SQL Editor**.
   > **Tips Dev:** Di menu **Authentication → Providers → Email**, kamu bisa matikan sementara *Confirm email* selama masa development agar tidak perlu cek email konfirmasi tiap kali testing daftar akun.
2. **API Key AI:** Siapkan `GEMINI_API_KEY` (atau `GEMINI_API_KEYS` dipisah koma jika punya lebih dari 1 key untuk rotasi gratis!) + opsional `GROQ_API_KEY`.
3. **Export CSV Kosakata V1:** Buka Google Sheet Duo-Review V1 → tab `Vocab_<username>` → **File > Download > Comma Separated Values (.csv)**.
4. **Akun Vercel:** Siapkan akun di https://vercel.com (hubungkan dengan GitHub) untuk deploy di Milestone 6.

### Langkah 2: Inisialisasi Next.js di `C:\belajarbahasa` (Jalankan di PowerShell)
```powershell
cd C:\belajarbahasa

npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"
npm install @google/genai @supabase/supabase-js @supabase/ssr lucide-react
```

### Langkah 3: Buat File `.env.local` di `C:\belajarbahasa\.env.local`
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...

# Mendukung 1 key atau multi-key (dipisah koma) untuk rotasi otomatis!
GEMINI_API_KEYS=AIzaSyKey1,AIzaSyKey2
GROQ_API_KEYS=gsk_optional_fallback
```
