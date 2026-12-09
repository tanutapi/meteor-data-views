import React, { useEffect, useRef, useState } from 'react';
import { checkActionParams, confirmText, defaultParams, type ActionDef } from '../shared/actions';
import { RecordError, type RecordValues } from '../shared/record';
import type { FieldDef } from '../shared/model';
import { ConfirmDialog } from './ConfirmDialog';
import { FieldWidget } from './FieldWidgets';

export interface ActionDialogProps {
  action: ActionDef;
  /** Records the action runs on, for `{count}` in the confirm text. */
  count: number;
  busy?: boolean;
  /** An error from the last run (e.g. the server refused a param), shown in the dialog. */
  error?: string | null;
  onRun: (params: RecordValues) => void;
  onCancel: () => void;
}

/**
 * The dialog before an action runs: its confirm text, and an input for each of its
 * `params` (a wizard). Values are checked here first and again on the server.
 */
export function ActionDialog({ action, count, busy, error, onRun, onCancel }: ActionDialogProps) {
  const params = action.params ?? [];
  if (params.length === 0) {
    return (
      <ConfirmDialog
        message={confirmText(action, count)}
        confirmLabel={action.label}
        danger={action.danger}
        busy={busy}
        onConfirm={() => onRun({})}
        onCancel={onCancel}
      />
    );
  }
  return <ParamsDialog action={action} count={count} busy={busy} error={error} onRun={onRun} onCancel={onCancel} />;
}

function ParamsDialog({ action, count, busy, error, onRun, onCancel }: ActionDialogProps) {
  const params = action.params!;
  const [values, setValues] = useState<RecordValues>(() => defaultParams(action));
  const [errors, setErrors] = useState<{ field: string; message: string }[]>([]);
  const [badInput, setBadInput] = useState<Set<string>>(new Set());
  const bodyRef = useRef<HTMLFormElement>(null);

  // Parents pass a new onCancel on each render; read it through a ref so the
  // effect below runs once and doesn't move the cursor back while typing.
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  useEffect(() => {
    bodyRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancelRef.current();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const submit = () => {
    if (busy) return;
    if (badInput.size) {
      setErrors([...badInput].map((f) => ({ field: f, message: `${params.find((p) => p.name === f)?.label ?? f}: invalid value` })));
      return;
    }
    try {
      const clean = checkActionParams(action, values);
      setErrors([]);
      onRun(clean);
    } catch (e) {
      if (e instanceof RecordError) setErrors(e.errors);
      else throw e;
    }
  };

  const invalid = new Set(errors.map((e) => e.field));
  const message = confirmText(action, count);
  const titleId = 'mdv-action-dialog-title';

  return (
    <div className="mdv-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="mdv-modal mdv-action-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="mdv-modal-header">
          <h4 id={titleId}>{action.label}</h4>
          <button type="button" className="mdv-modal-close" aria-label="Close" onClick={onCancel}>
            ×
          </button>
        </header>
        <form
          ref={bodyRef}
          className="mdv-modal-body"
          autoComplete="off"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {message && <p className="mdv-action-dialog-message">{message}</p>}
          <div className="mdv-form-group">
            {params.map((p) => {
              const id = `mdv-param-${action.name}-${p.name}`;
              const field = { ...p, editable: true } as FieldDef;
              return (
                <div key={p.name} className={`mdv-form-row mdv-form-field mdv-form-field-${p.type}`}>
                  <label className={`mdv-form-label${p.required ? ' is-required' : ''}`} htmlFor={id}>
                    {p.label ?? p.name}
                  </label>
                  <div className="mdv-form-value">
                    <FieldWidget
                      id={id}
                      field={field}
                      value={values[p.name]}
                      readonly={false}
                      required={!!p.required}
                      invalid={invalid.has(p.name)}
                      widget={p.widget}
                      placeholder={p.placeholder}
                      onChange={(v) => {
                        setValues((old) => ({ ...old, [p.name]: v }));
                        if (invalid.has(p.name)) setErrors((old) => old.filter((x) => x.field !== p.name));
                      }}
                      onInputError={(bad) =>
                        setBadInput((old) => {
                          const next = new Set(old);
                          if (bad) next.add(p.name);
                          else next.delete(p.name);
                          return next;
                        })
                      }
                    />
                    {p.help && <div className="mdv-form-help">{p.help}</div>}
                  </div>
                </div>
              );
            })}
          </div>
          {(errors.length > 0 || error) && (
            <ul className="mdv-action-dialog-errors" role="alert">
              {errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
              {error && errors.length === 0 && <li>{error}</li>}
            </ul>
          )}
          {/* Lets Enter submit from any input. */}
          <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
        </form>
        <footer className="mdv-modal-footer">
          <button
            type="button"
            className={`mdv-btn ${action.danger ? 'mdv-btn-danger' : 'mdv-btn-primary'}`}
            disabled={busy}
            onClick={submit}
          >
            {action.label}
          </button>
          <button type="button" className="mdv-btn" onClick={onCancel}>
            Cancel
          </button>
        </footer>
      </div>
    </div>
  );
}
