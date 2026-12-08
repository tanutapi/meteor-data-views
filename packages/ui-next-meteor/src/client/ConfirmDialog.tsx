import React, { useEffect, useRef } from 'react';

export interface ConfirmDialogProps {
  title?: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Odoo-style confirmation modal. Escape or the backdrop cancels. */
export function ConfirmDialog({
  title = 'Confirmation',
  message,
  confirmLabel = 'Ok',
  cancelLabel = 'Cancel',
  danger,
  busy,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="uin-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="uin-modal" role="dialog" aria-modal="true" aria-labelledby="uin-modal-title">
        <header className="uin-modal-header">
          <h4 id="uin-modal-title">{title}</h4>
          <button type="button" className="uin-modal-close" aria-label="Close" onClick={onCancel}>
            ×
          </button>
        </header>
        <div className="uin-modal-body">{message}</div>
        <footer className="uin-modal-footer">
          <button
            ref={confirmRef}
            type="button"
            className={`uin-btn ${danger ? 'uin-btn-danger' : 'uin-btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button type="button" className="uin-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
