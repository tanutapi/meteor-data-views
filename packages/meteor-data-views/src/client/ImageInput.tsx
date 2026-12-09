import React, { useEffect, useRef, useState } from 'react';

/**
 * How a form stores and shows `image` fields: the package keeps only the file id
 * in the record, and the app uploads the file (e.g. with ostrio:files or S3) and
 * says where to load it from.
 */
export interface ImageAdapter {
  /** Uploads a picked file and resolves to its id, the field's new value. */
  upload: (file: File) => Promise<string>;
  /** URL of a stored image, or null if it can't be shown (yet). */
  src: (id: string) => string | null | undefined;
  /** File types the picker offers and the widget accepts. Default `image/*`. */
  accept?: string;
  /** Largest file accepted, in bytes (checked before uploading; the server must check too). */
  maxBytes?: number;
}

export interface ImageInputProps {
  id: string;
  value: unknown;
  adapter?: ImageAdapter;
  readonly: boolean;
  invalid?: boolean;
  /** Alt text of the preview. */
  alt?: string;
  onChange: (value: string | null) => void;
}

const formatBytes = (n: number) =>
  n >= 1024 * 1024 ? `${Math.round((n / 1024 / 1024) * 10) / 10} MB` : `${Math.ceil(n / 1024)} KB`;

function acceptsType(accept: string, file: File): boolean {
  const name = file.name.toLowerCase();
  return accept
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith('.')) return name.endsWith(rule);
      if (rule.endsWith('/*')) return file.type.toLowerCase().startsWith(rule.slice(0, -1));
      return file.type.toLowerCase() === rule;
    });
}

/**
 * Odoo's image widget: a preview with Upload and Remove buttons. Uploading only
 * sets the field: the record changes when the form is saved, so a discarded upload
 * leaves an unused file for the app to clean up.
 */
export function ImageInput({ id, value, adapter, readonly, invalid, alt = '', onChange }: ImageInputProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Previews of files uploaded here, shown until the app can serve them.
  const [local, setLocal] = useState<Record<string, string>>({});
  const localRef = useRef(local);
  localRef.current = local;
  useEffect(() => () => Object.values(localRef.current).forEach((u) => URL.revokeObjectURL(u)), []);

  const fileId = typeof value === 'string' && value !== '' ? value : null;
  const url = fileId ? (local[fileId] ?? adapter?.src(fileId) ?? null) : null;
  // URLs that failed to load (deleted file, no access): show the placeholder instead.
  const [broken, setBroken] = useState<string | null>(null);
  const showImg = !!url && url !== broken;
  const accept = adapter?.accept ?? 'image/*';

  const pick = async (file: File | undefined) => {
    if (!file || !adapter) return;
    setError(null);
    if (!acceptsType(accept, file)) return setError('This file type is not accepted');
    if (adapter.maxBytes !== undefined && file.size > adapter.maxBytes) {
      return setError(`The file is too large (at most ${formatBytes(adapter.maxBytes)})`);
    }
    setBusy(true);
    try {
      const newId = await adapter.upload(file);
      setLocal((old) => ({ ...old, [newId]: URL.createObjectURL(file) }));
      onChange(newId);
    } catch (e) {
      const err = e as { reason?: string; message?: string };
      setError(err?.reason || err?.message || 'The upload failed');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const canEdit = !readonly && !!adapter;
  return (
    <div id={id} className={`mdv-image${invalid ? ' is-invalid' : ''}${busy ? ' is-busy' : ''}`}>
      <div className="mdv-image-preview">
        {showImg ? (
          <img src={url!} alt={alt} onError={() => setBroken(url)} />
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="40"
            height="40"
            role="img"
            aria-label={fileId ? 'Image not available' : 'No image'}
            className="mdv-image-empty"
          >
            <title>{fileId ? 'Image not available' : 'No image'}</title>
            <path
              fill="currentColor"
              d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v9.6l3.3-3.3a1 1 0 0 1 1.4 0l2.3 2.3 4.3-4.3a1 1 0 0 1 1.4 0L19 11.6V6H5Zm3.5 1.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
            />
          </svg>
        )}
        {busy && <span className="mdv-image-busy">Uploading…</span>}
      </div>
      {canEdit && (
        <div className="mdv-image-actions">
          <input
            ref={fileRef}
            type="file"
            accept={accept}
            hidden
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <button type="button" className="mdv-btn mdv-btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
            {fileId ? 'Replace' : 'Upload'}
          </button>
          {fileId && (
            <button
              type="button"
              className="mdv-btn mdv-btn-sm"
              disabled={busy}
              onClick={() => {
                setError(null);
                onChange(null);
              }}
            >
              Remove
            </button>
          )}
        </div>
      )}
      {error && (
        <div className="mdv-image-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
