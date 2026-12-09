import React, { useEffect, useState } from 'react';
import { fieldLabel, getField, type ModelDef } from '../shared/model';
import {
  buildCustomFilter,
  customFilterFields,
  customOperators,
  defaultRule,
  defaultValue,
  type CustomMatch,
  type CustomRule,
} from '../shared/customFilter';
import type { Domain } from '../shared/query';

export interface CustomFilterDialogProps {
  model: ModelDef;
  onApply: (filter: { label: string; domain: Domain }) => void;
  onClose: () => void;
}

/** Odoo's "Add Custom Filter" dialog: rules on searchable fields, all or any. */
export function CustomFilterDialog({ model, onApply, onClose }: CustomFilterDialogProps) {
  const fields = customFilterFields(model);
  const [rules, setRules] = useState<CustomRule[]>(() => {
    const r = defaultRule(model);
    return r ? [r] : [];
  });
  const [match, setMatch] = useState<CustomMatch>('all');
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const update = (i: number, patch: Partial<CustomRule>) => {
    setErrors([]);
    setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const changeField = (i: number, name: string) => {
    const field = getField(model, name);
    if (!field) return;
    update(i, { field: name, op: customOperators(field)[0].op, value: defaultValue(field) });
  };

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    const result = buildCustomFilter(model, rules, match);
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    onApply(result);
    onClose();
  };

  return (
    <div className="mdv-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="mdv-modal mdv-custom-filter"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mdv-custom-filter-title"
        onSubmit={apply}
      >
        <header className="mdv-modal-header">
          <h4 id="mdv-custom-filter-title">Add Custom Filter</h4>
          <button type="button" className="mdv-modal-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="mdv-modal-body">
          {rules.length > 1 && (
            <p className="mdv-custom-filter-match">
              Match{' '}
              <select className="mdv-input" value={match} onChange={(e) => setMatch(e.target.value as CustomMatch)}>
                <option value="all">all</option>
                <option value="any">any</option>
              </select>{' '}
              of the following rules:
            </p>
          )}
          {rules.map((rule, i) => {
            const field = getField(model, rule.field);
            const ops = field ? customOperators(field) : [];
            const op = ops.find((o) => o.op === rule.op);
            return (
              <div key={i} className="mdv-custom-filter-rule">
                <select
                  className="mdv-input"
                  aria-label="Field"
                  value={rule.field}
                  onChange={(e) => changeField(i, e.target.value)}
                >
                  {fields.map((f) => (
                    <option key={f.name} value={f.name}>
                      {fieldLabel(f)}
                    </option>
                  ))}
                </select>
                <select
                  className="mdv-input"
                  aria-label="Operator"
                  value={rule.op}
                  onChange={(e) => update(i, { op: e.target.value as CustomRule['op'] })}
                >
                  {ops.map((o) => (
                    <option key={o.op} value={o.op}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {field && op && !op.noValue ? (
                  <RuleValue model={model} rule={rule} onChange={(value) => update(i, { value })} />
                ) : (
                  <span className="mdv-custom-filter-novalue" />
                )}
                <button
                  type="button"
                  className="mdv-custom-filter-remove"
                  aria-label="Remove rule"
                  onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="mdv-link"
            onClick={() => {
              const r = defaultRule(model, rules[rules.length - 1]?.field);
              if (r) setRules((rs) => [...rs, r]);
            }}
          >
            + New Rule
          </button>
          {errors.length > 0 && (
            <ul className="mdv-custom-filter-errors" role="alert">
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
        <footer className="mdv-modal-footer">
          <button type="submit" className="mdv-btn mdv-btn-primary" disabled={rules.length === 0}>
            Add
          </button>
          <button type="button" className="mdv-btn" onClick={onClose}>
            Discard
          </button>
        </footer>
      </form>
    </div>
  );
}

// Kept outside the dialog so inputs keep focus while typing.
function RuleValue({
  model,
  rule,
  onChange,
}: {
  model: ModelDef;
  rule: CustomRule;
  onChange: (value: unknown) => void;
}) {
  const field = getField(model, rule.field)!;
  switch (field.type) {
    case 'boolean':
      return (
        <select
          className="mdv-input"
          aria-label="Value"
          value={rule.value === false ? 'false' : 'true'}
          onChange={(e) => onChange(e.target.value === 'true')}
        >
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      );
    case 'selection':
      return (
        <select
          className="mdv-input"
          aria-label="Value"
          value={String(rule.value ?? '')}
          onChange={(e) => onChange(e.target.value)}
        >
          {field.selection!.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      );
    case 'date':
    case 'datetime':
      return (
        <input
          className="mdv-input"
          type="date"
          aria-label="Value"
          value={String(rule.value ?? '')}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'integer':
    case 'float':
    case 'monetary':
      return (
        <input
          className="mdv-input"
          inputMode="decimal"
          aria-label="Value"
          value={String(rule.value ?? '')}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <input
          className="mdv-input"
          aria-label="Value"
          value={String(rule.value ?? '')}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}
