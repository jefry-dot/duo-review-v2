'use client';

import React from 'react';

interface ConfirmModalProps {
  open: boolean;
  icon?: string;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'red' | 'blue';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  icon = '⚠️',
  title,
  description,
  confirmLabel = 'Lanjutkan',
  cancelLabel = 'Batal',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const confirmClass =
    variant === 'red'
      ? 'duo-btn-red'
      : variant === 'blue'
        ? 'duo-btn-blue'
        : 'duo-btn-primary';

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[#0a0f12]/85 p-4 backdrop-blur-md animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div className="duo-card w-full max-w-[360px] p-5 text-center shadow-2xl">
        <div className="mb-2 text-4xl leading-none">{icon}</div>
        <h3 className="mb-1.5 text-lg font-black text-duo-text">{title}</h3>
        <p className="mb-5 text-sm leading-relaxed text-duo-muted">
          {description}
        </p>
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="duo-btn duo-btn-ghost flex-1"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`duo-btn ${confirmClass} flex-1`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
