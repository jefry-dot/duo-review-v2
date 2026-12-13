'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';

interface ToastItem {
  id: number;
  message: string;
}

interface ToastContextValue {
  toast: (message: string, durationMs?: number) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toast: () => undefined,
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);

  const toast = useCallback((message: string, durationMs = 3000) => {
    const id = Date.now();
    setItem({ id, message });
    window.setTimeout(() => {
      setItem((prev) => (prev && prev.id === id ? null : prev));
    }, durationMs);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {item && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[120] w-fit max-w-[min(360px,calc(100vw-32px))] -translate-x-1/2 animate-fade-in rounded-xl border border-duo-line bg-[#0a0f12]/95 px-4 py-2.5 text-center text-sm font-bold text-white shadow-xl"
        >
          {item.message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
