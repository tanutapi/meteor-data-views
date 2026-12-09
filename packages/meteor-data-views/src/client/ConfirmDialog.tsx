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
    <div className="mdv-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="mdv-modal" role="dialog" aria-modal="true" aria-labelledby="mdv-modal-title">
        <header className="mdv-modal-header">
          <h4 id="mdv-modal-title">{title}</h4>
          <button type="button" className="mdv-modal-close" aria-label="Close" onClick={onCancel}>
            ×
          </button>
        </header>
        <div className="mdv-modal-body">{message}</div>
        <footer className="mdv-modal-footer">
          <button
            ref={confirmRef}
            type="button"
            className={`mdv-btn ${danger ? 'mdv-btn-danger' : 'mdv-btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button type="button" className="mdv-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
