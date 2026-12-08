import { describe, expect, it } from 'vitest';
import { defineModel, fieldLabel, searchableFields, sortableFields } from './model';

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'internalNotes', type: 'text' },
  ],
});

describe('defineModel', () => {
  it('rejects duplicate fields', () => {
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'a', type: 'char' }, { name: 'a', type: 'char' }] }),
    ).toThrow(/duplicate/);
  });

  it('rejects operator-like field names', () => {
    expect(() => defineModel({ name: 'x', fields: [{ name: '$where', type: 'char' }] })).toThrow(/invalid/);
  });

  it('requires a selection list for selection fields', () => {
    expect(() => defineModel({ name: 'x', fields: [{ name: 's', type: 'selection' }] })).toThrow(/selection/);
  });

  it('lists searchable and sortable fields only', () => {
    expect(searchableFields(model).map((f) => f.name)).toEqual(['name']);
    expect(sortableFields(model).map((f) => f.name)).toEqual(['name', 'createdAt']);
  });

  it('derives labels', () => {
    expect(fieldLabel({ name: 'createdAt', type: 'datetime' })).toBe('Created At');
    expect(fieldLabel({ name: 'x', type: 'char', label: 'Custom' })).toBe('Custom');
  });
});
