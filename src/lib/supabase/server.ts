import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabaseEnv } from './config';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import type { UserProfile } from '@/types/database';

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabaseEnv();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is ignored;
          // proxy.ts handles refreshing session cookies.
        }
      },
    },
  });
}

export async function getAuthenticatedContext(): Promise<{
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  user: { id: string; email?: string } | null;
  profile: UserProfile | null;
  isConfigured: boolean;
}> {
  const { isConfigured } = getSupabaseEnv();
  const supabase = await createServerSupabaseClient();

  if (!isConfigured) {
    return { supabase, user: null, profile: null, isConfigured: false };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, user: null, profile: null, isConfigured: true };
  }

  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (existingProfile) {
    const typedProfile = existingProfile as UserProfile;
    return {
      supabase,
      user: { id: user.id, email: user.email },
      profile: {
        ...typedProfile,
        target_lang: resolveActiveTargetLang(typedProfile.target_lang),
        email: user.email,
      },
      isConfigured: true,
    };
  }

  // Fallback self-heal if user existed before trigger was created
  const meta = user.user_metadata || {};
  const fallbackUsername = String(
    meta.username ||
      `${(user.email || 'user').split('@')[0]}_${user.id.slice(0, 4)}`
  )
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '_');

  const { data: inserted } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        username: fallbackUsername,
        target_lang: resolveActiveTargetLang(String(meta.target_lang || 'English')),
        native_lang: String(meta.native_lang || 'Indonesian'),
        cefr_level: String(meta.cefr_level || 'B1'),
        toefl_track: String(meta.toefl_track || 'ITP'),
        daily_goal_minutes: 30,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  return {
    supabase,
    user: { id: user.id, email: user.email },
    profile: inserted
      ? {
          ...(inserted as UserProfile),
          target_lang: resolveActiveTargetLang((inserted as UserProfile).target_lang),
          email: user.email,
        }
      : {
          id: user.id,
          username: fallbackUsername,
          email: user.email,
          target_lang: 'English',
          native_lang: 'Indonesian',
          cefr_level: 'B1',
          toefl_track: 'ITP',
          daily_goal_minutes: 30,
        },
    isConfigured: true,
  };
}
