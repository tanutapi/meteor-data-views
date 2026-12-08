import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { defaultValues, missingRequired, RecordError, sameValue, sanitizeValues } from './record';

const model = defineModel({
  name: 'test.partner',
  fields: [
    { name: 'name', type: 'char', editable: true, required: true, maxLength: 10 },
    { name: 'notes', type: 'text', editable: true },
    { name: 'stage', type: 'selection', editable: true, selection: [['new', 'New'], ['won', 'Won']], default: 'new' },
    { name: 'credit', type: 'monetary', editable: true },
    { name: 'qty', type: 'integer', editable: true },
    { name: 'active', type: 'boolean', editable: true },
    { name: 'due', type: 'date', editable: true },
    { name: 'createdAt', type: 'datetime', default: () => new Date(0) },
  ],
});

const errorsOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof RecordError) return e.errors.map((x) => x.field);
    throw e;
  }
  return [];
};

describe('sanitizeValues', () => {
  it('accepts editable fields with the right types', () => {
    const due = new Date('2026-12-08');
    expect(
      sanitizeValues(model, { name: 'A', stage: 'won', credit: 1.5, qty: 3, active: false, due, notes: null }),
    ).toEqual({ name: 'A', stage: 'won', credit: 1.5, qty: 3, active: false, due, notes: null });
  });

  it('rejects fields that are not editable or not declared (secret fields)', () => {
    expect(errorsOf(() => sanitizeValues(model, { createdAt: new Date() }))).toEqual(['createdAt']);
    expect(errorsOf(() => sanitizeValues(model, { internalNotes: 'x' }))).toEqual(['internalNotes']);
    expect(errorsOf(() => sanitizeValues(model, { _id: 'x' }))).toEqual(['_id']);
    expect(errorsOf(() => sanitizeValues(model, { $set: { a: 1 } }))).toEqual(['$set']);
  });

  it('type-checks every value and reports all problems', () => {
    expect(
      errorsOf(() =>
        sanitizeValues(model, {
          name: 'far too long a name',
          stage: 'lost',
          credit: Infinity,
          qty: 1.5,
          active: 'yes',
          due: 'not a date',
          notes: { $gt: '' },
        }),
      ),
    ).toEqual(['name', 'stage', 'credit', 'qty', 'active', 'due', 'notes']);
  });

  it('converts ISO strings to dates', () => {
    expect(sanitizeValues(model, { due: '2026-12-08T00:00:00Z' }).due).toBeInstanceOf(Date);
  });

  it('rejects non-objects', () => {
    expect(() => sanitizeValues(model, ['name'])).toThrow(RecordError);
    expect(() => sanitizeValues(model, null)).toThrow(RecordError);
  });
});

describe('missingRequired', () => {
  it('flags empty required fields', () => {
    expect(missingRequired(model, { name: '  ' }).map((e) => e.field)).toEqual(['name']);
    expect(missingRequired(model, { name: 'A' })).toEqual([]);
    expect(missingRequired(model, { notes: 'x' }, ['notes'])).toEqual([]);
  });
});

describe('defaultValues and sameValue', () => {
  it('fills defaults, calling functions', () => {
    expect(defaultValues(model)).toEqual({ stage: 'new', createdAt: new Date(0) });
  });
  it('treats empty values and equal dates as the same', () => {
    expect(sameValue('', null)).toBe(true);
    expect(sameValue(new Date(1), new Date(1))).toBe(true);
    expect(sameValue(0, null)).toBe(false);
    expect(sameValue(false, null)).toBe(false);
  });
});
