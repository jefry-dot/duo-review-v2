'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  getTtsVoicePrefServerSnapshot,
  getTtsVoicePrefSnapshot,
  setTtsVoicePreference,
  subscribeTtsVoicePref,
  type TtsVoicePreference,
} from '@/lib/audio-fx';
import { resolveActiveTargetLang } from '@/lib/feature-flags';
import { todayDateString, type UserProfile } from '@/types/database';

interface AppContextValue {
  profile: UserProfile;
  streak: number;
  todaySeconds: number;
  totalSeconds: number;
  advancedMode: boolean;
  setAdvancedMode: (next: boolean) => void;
  ttsVoicePref: TtsVoicePreference;
  setTtsVoicePref: (next: TtsVoicePreference) => void;
  updateProfileState: (next: Partial<UserProfile>) => void;
  setStreak: (n: number) => void;
  refreshStudyTime: () => Promise<void>;
}

const ADVANCED_MODE_STORAGE_KEY = 'duo_review_advanced_mode';
const advancedModeListeners = new Set<() => void>();

function subscribeAdvancedMode(onStoreChange: () => void): () => void {
  advancedModeListeners.add(onStoreChange);
  if (typeof window === 'undefined') {
    return () => {
      advancedModeListeners.delete(onStoreChange);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === ADVANCED_MODE_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    advancedModeListeners.delete(onStoreChange);
    window.removeEventListener('storage', onStorage);
  };
}

function getAdvancedModeSnapshot(): boolean {
  try {
    return window.localStorage.getItem(ADVANCED_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getAdvancedModeServerSnapshot(): boolean {
  return false;
}

const AppContext = createContext<AppContextValue | null>(null);

interface AppProviderProps {
  initialProfile: UserProfile;
  initialStreak: number;
  initialTodaySeconds: number;
  initialTotalSeconds: number;
  children: React.ReactNode;
}

export function AppProvider({
  initialProfile,
  initialStreak,
  initialTodaySeconds,
  initialTotalSeconds,
  children,
}: AppProviderProps) {
  const [localPatch, setLocalPatch] = useState<{
    base: UserProfile;
    patch: Partial<UserProfile>;
  }>({ base: initialProfile, patch: {} });
  const rawProfile: UserProfile =
    localPatch.base === initialProfile
      ? { ...initialProfile, ...localPatch.patch }
      : initialProfile;
  const profile: UserProfile = {
    ...rawProfile,
    target_lang: resolveActiveTargetLang(rawProfile.target_lang),
  };

  const [streak, setStreak] = useState<number>(initialStreak);
  const [todaySeconds, setTodaySeconds] = useState<number>(initialTodaySeconds);
  const [totalSeconds, setTotalSeconds] = useState<number>(initialTotalSeconds);
  const advancedMode = useSyncExternalStore(
    subscribeAdvancedMode,
    getAdvancedModeSnapshot,
    getAdvancedModeServerSnapshot
  );

  const ttsVoicePref = useSyncExternalStore(
    subscribeTtsVoicePref,
    getTtsVoicePrefSnapshot,
    getTtsVoicePrefServerSnapshot
  );

  const setTtsVoicePref = useCallback((next: TtsVoicePreference) => {
    setTtsVoicePreference(next);
  }, []);

  const setAdvancedMode = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(ADVANCED_MODE_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // Ignore storage access error
    }
    advancedModeListeners.forEach((listener) => listener());
  }, []);

  const pendingDeltaRef = useRef<number>(0);
  const flushingRef = useRef<boolean>(false);
  const activeDateRef = useRef<string>(todayDateString());

  const flushStudySeconds = useCallback(
    async (useBeacon = false, dateOverride?: string) => {
      const delta = pendingDeltaRef.current;
      if (delta <= 0) return;
      if (!useBeacon && flushingRef.current) return;

      const targetDate = dateOverride || activeDateRef.current;
      pendingDeltaRef.current = 0;
      const payload = JSON.stringify({ date: targetDate, delta });

      if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/study-time', blob);
        return;
      }

      flushingRef.current = true;
      try {
        const res = await fetch('/api/study-time', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            todaySeconds?: number;
            totalSeconds?: number;
          };
          if (
            typeof data.todaySeconds === 'number' &&
            targetDate === activeDateRef.current
          ) {
            setTodaySeconds(data.todaySeconds + pendingDeltaRef.current);
          }
          if (typeof data.totalSeconds === 'number') {
            setTotalSeconds((prev) =>
              Math.max(prev, data.totalSeconds! + pendingDeltaRef.current)
            );
          }
        } else if (targetDate === activeDateRef.current) {
          pendingDeltaRef.current += delta;
        }
      } catch {
        if (targetDate === activeDateRef.current) {
          pendingDeltaRef.current += delta;
        }
      } finally {
        flushingRef.current = false;
      }
    },
    []
  );

  const refreshStudyTime = useCallback(async () => {
    try {
      const localToday = todayDateString();
      activeDateRef.current = localToday;
      const res = await fetch(
        `/api/study-time?date=${encodeURIComponent(localToday)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        todaySeconds?: number;
        totalSeconds?: number;
      };
      if (typeof data.todaySeconds === 'number') {
        setTodaySeconds(data.todaySeconds + pendingDeltaRef.current);
      }
      if (typeof data.totalSeconds === 'number') {
        setTotalSeconds(data.totalSeconds + pendingDeltaRef.current);
      }
    } catch {
      // Ignore network hiccup
    }
  }, []);

  // Sync initial SSR UTC date with browser local date right after mount
  useEffect(() => {
    void refreshStudyTime();
  }, [refreshStudyTime]);

  // Tick every 1s when tab is active, flush to Supabase RPC every 30s, and handle midnight rollover
  useEffect(() => {
    const tickId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;

      const nowDate = todayDateString();
      if (nowDate !== activeDateRef.current) {
        const prevDate = activeDateRef.current;
        if (pendingDeltaRef.current > 0) {
          void flushStudySeconds(false, prevDate);
        }
        activeDateRef.current = nowDate;
        pendingDeltaRef.current = 1;
        setTodaySeconds(1);
        setTotalSeconds((prev) => prev + 1);
        return;
      }

      pendingDeltaRef.current += 1;
      setTodaySeconds((prev) => prev + 1);
      setTotalSeconds((prev) => prev + 1);

      if (pendingDeltaRef.current >= 30) {
        void flushStudySeconds(false);
      }
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushStudySeconds(true);
      } else {
        void refreshStudyTime();
      }
    };

    const handlePageHide = () => {
      void flushStudySeconds(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(tickId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      void flushStudySeconds(true);
    };
  }, [flushStudySeconds, refreshStudyTime]);

  const updateProfileState = useCallback(
    (next: Partial<UserProfile>) => {
      setLocalPatch((prev) => ({
        base: initialProfile,
        patch: prev.base === initialProfile ? { ...prev.patch, ...next } : next,
      }));
    },
    [initialProfile]
  );

  return (
    <AppContext.Provider
      value={{
        profile,
        streak,
        todaySeconds,
        totalSeconds,
        advancedMode,
        setAdvancedMode,
        ttsVoicePref,
        setTtsVoicePref,
        updateProfileState,
        setStreak,
        refreshStudyTime,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
