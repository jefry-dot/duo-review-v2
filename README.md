# 🦉 Duo-Review V2

Aplikasi belajar bahasa modern (**Next.js 16 App Router + PWA + Supabase + Vercel + Gemini AI `@google/genai`**) sebagai migrasi & upgrade dari Duo-Review V1.

## ✨ Fitur Utama

- **🧠 SM-2 Spaced Repetition + Bank Soal Cache (`/review`)**: Penjadwalan adaptif SuperMemo SM-2, Duolingo-style Word Bank (tap/drag + keyboard toggle), audio FX, dan cache soal di `question_bank` untuk hemat kuota AI.
- **📚 Manajemen Kosakata Multi-Bahasa + Import CSV V1 (`/vocab`)**: Kosakata terpisah total per `target_lang`, filter cepat, Edit Modal + AI Enrich (IPA Phonetics), dan **Import CSV langsung dari Google Sheets V1** (mempertahankan seluruh jadwal SM-2).
- **🎓 4-Step Guided Study Room & Adaptive Placement Test (`/learn`)**: Pilih Materi → Konsep & Slide + IPA → Kuis 4 Soal → Auto-Save ke Review, Personal AI Advisor, Placement Test 10 soal (deteksi CEFR `A1–C1`), 12 Modul Inti TOEFL, dan 6 Tahap Bahasa Rusia.
- **🎯 TOEFL Command Center (`/toefl`)**: Simulasi *Structure*, *Error Recognition `[A-D]`*, *Academic Vocab*, **Desktop Split-Screen Long Reading**, **Audio-Only Multi-Speaker Listening (`gemini-3.8-flash-tts`) + Note-Taking + IndexedDB Cache**, Exam Countdown Timer, dan **TOEFL Writing Lab** (rubrik Band 0–5 + Native Band-5 Rewrite).
- **🎙️ Speaking Studio & Live Voice Tutor (`/speaking`)**: Shadowing Lab (IPA + TTS), TOEFL iBT Speaking 15s→45s Evaluator (`gemini-3.5-transcribe` verbatim + `gemini-3.8-flash` multimodal audio), dan **Real-Time 2-Way Voice Call Tutor (`gemini-3.8-live`)** via server-minted Ephemeral Token.
- **✍️ Modul Khusus Bahasa Rusia (`/russian-write`)**: Muncul otomatis saat `target_lang === 'Russian'` — Kanvas Menulis Cetak/Kursif + Kuis 33 Huruf Cyrillic (0 kuota AI).
- **💬 Personal AI Coach Persisten (`/coach`) & 📊 Statistik Tersinkron (`/stats`)**: Riwayat chat tersimpan di Supabase (`coach_messages`), waktu belajar sinkron lintas HP & Laptop via RPC `increment_study_seconds`, serta grafik kelemahan TOEFL/Speaking.

## 🚀 Setup Cepat (Lokal & Vercel)

1. **Buat Project Supabase** di [supabase.com](https://supabase.com) (region Singapore).
2. Jalankan seluruh isi [`supabase/schema.sql`](./supabase/schema.sql) di **Supabase SQL Editor**.
   - *Tips Dev:* Di **Authentication → Providers → Email**, kamu bisa mematikan sementara *Confirm email* agar testing pendaftaran akun langsung masuk.
3. Salin `.env.local.example` menjadi `.env.local` dan isi credential:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
   GEMINI_API_KEYS=AIzaSyKey1,AIzaSyKey2
   GROQ_API_KEYS=gsk_optional_fallback
   ```
4. Jalankan lokal:
   ```powershell
   npm install
   npm run dev
   ```
5. **Deploy ke Vercel**: Push repo ini ke GitHub, import di [vercel.com](https://vercel.com), masukkan 4 Environment Variables di atas, lalu Deploy untuk mendapatkan HTTPS otomatis (syarat PWA Installable & akses Mikrofon HP).
