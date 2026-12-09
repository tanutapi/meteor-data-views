import { useCallback, useMemo, useRef, useState } from 'react';
import { Meteor } from 'meteor/meteor';
import type { Mongo } from 'meteor/mongo';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { fieldLabel, getField, type ModelDef } from '../shared/model';
import { listPublicationName } from '../shared/query';
import { getPath } from '../shared/path';
import {
  createMethodName,
  defaultValues,
  isEmptyValue,
  sameValue,
  writeMethodName,
  type FieldError,
  type RecordValues,
} from '../shared/record';

export interface FormRecord<T> {
  /** Record id, or null for a new record. */
  id: string | null;
  isNew: boolean;
  /** The saved record (null while loading, for a new record, or when not found). */
  record: T | null;
  /** Saved values with unsaved changes on top: what the form shows. */
  values: RecordValues;
  /** Fields changed since the last save. */
  changedFields: string[];
  dirty: boolean;
  loading: boolean;
  /** The record doesn't exist or the user can't read it. */
  notFound: boolean;
  saving: boolean;
  /** Fields currently marked invalid (required and empty, bad number, server refusal). */
  invalid: Set<string>;
  setValue: (field: string, value: unknown) => void;
  /** Marks an input as holding text that isn't a valid value (e.g. "12a" in a number). */
  setInputError: (field: string, bad: boolean) => void;
  /** Required on this form only (a `required` prop), besides the model's own. */
  setRequired: (field: string, required: boolean) => void;
  /**
   * Validates and saves. Resolves to the record id, or null when the record is
   * invalid or the server refused (see `lastError`).
   */
  save: () => Promise<string | null>;
  discard: () => void;
  lastError: string | null;
}

interface Draft {
  id: string | null;
  /** Bumped by "New" so a second new record starts clean. */
  generation: number;
  changes: RecordValues;
  defaults: RecordValues;
}

/**
 * State of one record in a form: subscribes to it (declared fields only), holds
 * unsaved changes, and saves them through the model's write / create methods.
 * Fields you haven't touched keep updating live if someone else saves.
 */
export function useFormRecord<T extends { _id: string }>(
  model: ModelDef,
  collection: Mongo.Collection<T>,
  id: string | null,
): FormRecord<T> {
  const [draft, setDraft] = useState<Draft>(() => ({ id, generation: 0, changes: {}, defaults: id ? {} : defaultValues(model) }));
  const [saving, setSaving] = useState(false);
  const [inputErrors, setInputErrors] = useState<Record<string, true>>({});
  const [serverInvalid, setServerInvalid] = useState<string[]>([]);
  const [showRequired, setShowRequired] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const extraRequired = useRef(new Set<string>());

  // Another record (or a new one) opened: start from a clean draft.
  let current = draft;
  if (draft.id !== id) {
    current = { id, generation: draft.generation + 1, changes: {}, defaults: id ? {} : defaultValues(model) };
    setDraft(current);
    setInputErrors({});
    setServerInvalid([]);
    setShowRequired(false);
    setLastError(null);
  }

  const isSubLoading = useSubscribe(id ? listPublicationName(model) : undefined, id ? [id] : []);
  const subLoading = id ? isSubLoading() : false;
  const record = useTracker(
    () => (id ? ((collection.findOne({ _id: id } as Mongo.Selector<T>) as T | undefined) ?? null) : null),
    [collection, id],
  );

  // Values are keyed by field name, so `profile.name` is read from the embedded document.
  const base: RecordValues = useMemo(() => {
    if (!id) return current.defaults;
    if (!record) return {};
    const out: RecordValues = { _id: record._id };
    for (const f of model.fields) {
      const v = getPath(record, f.name);
      if (v !== undefined) out[f.name] = v;
    }
    return out;
  }, [id, record, model, current.defaults]);
  const values = useMemo(() => ({ ...base, ...current.changes }), [base, current.changes]);
  const changedFields = Object.keys(current.changes).filter((k) => !sameValue(current.changes[k], base[k]));
  const dirty = changedFields.length > 0;

  const requiredFields = model.fields
    .filter((f) => f.required || extraRequired.current.has(f.name))
    .map((f) => f.name);
  const invalid = new Set<string>([
    ...Object.keys(inputErrors),
    ...serverInvalid,
    ...(showRequired ? requiredFields.filter((f) => isEmptyValue(values[f])) : []),
  ]);

  const setValue = useCallback((field: string, value: unknown) => {
    setDraft((d) => ({ ...d, changes: { ...d.changes, [field]: value } }));
    setServerInvalid((s) => (s.includes(field) ? s.filter((f) => f !== field) : s));
  }, []);

  const setInputError = useCallback((field: string, bad: boolean) => {
    setInputErrors((errs) => {
      if (!!errs[field] === bad) return errs;
      const next = { ...errs };
      if (bad) next[field] = true;
      else delete next[field];
      return next;
    });
  }, []);

  const setRequired = useCallback((field: string, required: boolean) => {
    if (required) extraRequired.current.add(field);
    else extraRequired.current.delete(field);
  }, []);

  const discard = useCallback(() => {
    setDraft((d) => ({ ...d, changes: {}, defaults: d.id ? {} : defaultValues(model) }));
    setInputErrors({});
    setServerInvalid([]);
    setShowRequired(false);
    setLastError(null);
  }, [model]);

  const label = (name: string) => {
    const f = getField(model, name);
    return f ? fieldLabel(f) : name;
  };

  const save = async (): Promise<string | null> => {
    const missing: FieldError[] = requiredFields
      .filter((f) => isEmptyValue(values[f]))
      .map((f) => ({ field: f, message: `${label(f)} is required` }));
    const bad = [...new Set([...Object.keys(inputErrors), ...missing.map((m) => m.field)])];
    if (bad.length) {
      setShowRequired(true);
      setLastError(`Invalid fields: ${bad.map(label).join(', ')}`);
      return null;
    }
    if (id && !dirty) return id;

    setSaving(true);
    setLastError(null);
    try {
      if (id) {
        const changed: RecordValues = {};
        for (const k of changedFields) changed[k] = current.changes[k] === undefined ? null : current.changes[k];
        await Meteor.callAsync(writeMethodName(model), { id, values: changed });
        // The publication has delivered the saved values by now; drop the draft.
        setDraft((d) => (d.id === id ? { ...d, changes: {} } : d));
        setShowRequired(false);
        return id;
      }
      const toSend: RecordValues = {};
      for (const [k, v] of Object.entries(values)) {
        if (getField(model, k)?.editable && v !== undefined) toSend[k] = v;
      }
      const newId: string = await Meteor.callAsync(createMethodName(model), { values: toSend });
      setDraft((d) => ({ ...d, changes: {} }));
      setShowRequired(false);
      return newId;
    } catch (e) {
      const err = e as Meteor.Error;
      let fields: string[] = [];
      try {
        fields = JSON.parse(String(err.details ?? '{}')).fields ?? [];
      } catch {
        /* details is not ours */
      }
      setServerInvalid(fields.filter(Boolean));
      setLastError(err.reason || err.message || 'Could not save the record');
      return null;
    } finally {
      setSaving(false);
    }
  };

  return {
    id,
    isNew: id === null,
    record,
    values,
    changedFields,
    dirty,
    loading: subLoading,
    notFound: !!id && !subLoading && !record,
    saving,
    invalid,
    setValue,
    setInputError,
    setRequired,
    save,
    discard,
    lastError,
  };
}
