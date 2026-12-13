export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';

  const isConfigured =
    Boolean(url && anonKey) &&
    !url.includes('xxxxxxxxxxxx') &&
    url.startsWith('http');

  return {
    url: isConfigured ? url : 'https://placeholder.supabase.co',
    anonKey: isConfigured ? anonKey : 'placeholder-anon-key',
    isConfigured,
  };
}
