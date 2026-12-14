'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { getSupabaseEnv } from '@/lib/supabase/config';
import { useToast } from '@/components/providers/ToastProvider';
import { DEFAULT_TARGET_LANG, ENABLE_MULTILANG } from '@/lib/feature-flags';
import {
  SUPPORTED_LANGUAGES,
  TOEFL_TRACKS,
  type ToeflTrack,
} from '@/types/database';

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { isConfigured } = getSupabaseEnv();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regTargetLang, setRegTargetLang] = useState('English');
  const [regNativeLang, setRegNativeLang] = useState('Indonesian');
  const [regToeflTrack, setRegToeflTrack] = useState<ToeflTrack>('ITP');

  const getSafeNextPath = (): string => {
    if (typeof window === 'undefined') return '/home';
    const next = new URLSearchParams(window.location.search).get('next') || '';
    if (next.startsWith('/') && !next.startsWith('//') && next !== '/login') {
      return next;
    }
    return '/home';
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfigured) {
      toast('Isi NEXT_PUBLIC_SUPABASE_URL & ANON_KEY di .env.local dulu ya!');
      return;
    }
    if (!loginEmail.trim() || !loginPassword) {
      toast('Harap isi email dan password');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });

      if (error) {
        toast(
          error.message.includes('Invalid login')
            ? 'Email atau password salah.'
            : error.message
        );
        return;
      }

      toast('Selamat datang kembali! 🦉');
      router.replace(getSafeNextPath());
      router.refresh();
    } catch {
      toast('Gagal terhubung ke Supabase. Cek koneksi internet atau env var.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfigured) {
      toast('Isi NEXT_PUBLIC_SUPABASE_URL & ANON_KEY di .env.local dulu ya!');
      return;
    }
    const cleanUser = regUsername.trim().toLowerCase();
    if (cleanUser.length < 3) {
      toast('Username minimal 3 karakter.');
      return;
    }
    if (!/^[a-z0-9_.-]+$/.test(cleanUser)) {
      toast('Username hanya boleh huruf kecil, angka, titik, atau underscore.');
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      toast('Masukkan alamat email yang valid.');
      return;
    }
    if (regPassword.length < 6) {
      toast('Password minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: regEmail.trim(),
        password: regPassword,
        options: {
          data: {
            username: cleanUser,
            target_lang: ENABLE_MULTILANG ? regTargetLang : DEFAULT_TARGET_LANG,
            native_lang: regNativeLang.trim() || 'Indonesian',
            toefl_track: regToeflTrack,
          },
        },
      });

      if (error) {
        toast(error.message);
        return;
      }

      if (data.session) {
        toast('Akun berhasil dibuat! Selamat belajar 🎉');
        router.replace(getSafeNextPath());
        router.refresh();
      } else {
        toast(
          'Pendaftaran berhasil! Cek email untuk konfirmasi (atau matikan Confirm Email di Supabase Auth untuk dev).',
          5500
        );
        setTab('login');
        setLoginEmail(regEmail.trim());
      }
    } catch {
      toast('Gagal mendaftar. Coba beberapa saat lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-duo-bg px-4 py-8">
      <div className="w-full max-w-[460px]">
        <div className="duo-card p-6 sm:p-7">
          <div className="text-center">
            <div className="mb-2 text-5xl">🦉</div>
            <h1 className="text-2xl font-black tracking-tight text-duo-text">
              Duo-Review <span className="text-duo-blue">V2</span>
            </h1>
            <p className="mt-1 mb-5 text-sm text-duo-muted">
              SM-2 Spaced Repetition · TOEFL ITP/iBT · Speaking &amp; Live AI
            </p>
          </div>

          {!isConfigured && (
            <div className="mb-5 rounded-xl border-2 border-duo-yellow/45 bg-duo-yellow/10 p-3.5 text-left text-xs leading-relaxed text-duo-text">
              <div className="mb-1 font-black text-duo-yellow">
                ⚙️ Setup .env.local Diperlukan
              </div>
              Salin <code className="rounded bg-duo-bg px-1 py-0.5">.env.local.example</code>{' '}
              ke <code className="rounded bg-duo-bg px-1 py-0.5">.env.local</code>, isi{' '}
              <b>NEXT_PUBLIC_SUPABASE_URL</b>, <b>NEXT_PUBLIC_SUPABASE_ANON_KEY</b>, dan{' '}
              <b>GEMINI_API_KEYS</b>, lalu jalankan{' '}
              <code className="rounded bg-duo-bg px-1 py-0.5">supabase/schema.sql</code> di
              SQL Editor Supabase.
            </div>
          )}

          {/* Auth Tabs */}
          <div className="mb-5 flex rounded-xl border border-duo-line bg-duo-bg p-1">
            <button
              type="button"
              onClick={() => setTab('login')}
              className={`flex-1 rounded-lg py-2 text-sm font-extrabold transition ${
                tab === 'login'
                  ? 'bg-duo-card text-duo-text shadow-sm'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setTab('register')}
              className={`flex-1 rounded-lg py-2 text-sm font-extrabold transition ${
                tab === 'register'
                  ? 'bg-duo-card text-duo-text shadow-sm'
                  : 'text-duo-muted hover:text-duo-text'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          {tab === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="budi@example.com"
                  autoComplete="email"
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  className="duo-input"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="duo-btn duo-btn-primary mt-2 w-full"
              >
                {loading ? 'Masuk...' : 'Masuk Sekarang'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="contoh: budi_toefl"
                  autoComplete="username"
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="budi@example.com"
                  autoComplete="email"
                  className="duo-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  autoComplete="new-password"
                  className="duo-input"
                />
              </div>

              <div className={`grid grid-cols-1 gap-3 ${ENABLE_MULTILANG ? 'sm:grid-cols-2' : ''}`}>
                {ENABLE_MULTILANG && (
                  <div>
                    <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                      Bahasa Target
                    </label>
                    <select
                      value={regTargetLang}
                      onChange={(e) => setRegTargetLang(e.target.value)}
                      className="duo-input"
                    >
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                    Track TOEFL
                  </label>
                  <select
                    value={regToeflTrack}
                    onChange={(e) =>
                      setRegToeflTrack(e.target.value as ToeflTrack)
                    }
                    className="duo-input"
                  >
                    {TOEFL_TRACKS.map((t) => (
                      <option key={t} value={t}>
                        TOEFL {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-extrabold tracking-wider text-duo-muted uppercase">
                  Bahasa Penjelasan
                </label>
                <input
                  type="text"
                  value={regNativeLang}
                  onChange={(e) => setRegNativeLang(e.target.value)}
                  placeholder="Indonesian"
                  className="duo-input"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="duo-btn duo-btn-primary mt-2 w-full"
              >
                {loading ? 'Menyiapkan Akun...' : 'Daftar Akun Baru'}
              </button>
            </form>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-duo-muted">
          Multi-device sync (HP &amp; Laptop bersamaan) · Installable PWA
        </p>
      </div>
    </div>
  );
}
