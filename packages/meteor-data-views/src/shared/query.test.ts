import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { domainToSelector, normalizePaging, sortToMongo, modelProjection } from './query';

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'credit', type: 'monetary', searchable: true, sortable: true },
    { name: 'isCompany', type: 'boolean', searchable: true },
    { name: 'country', type: 'selection', searchable: true, selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
    { name: 'createdAt', type: 'datetime', searchable: true, sortable: true },
    { name: 'phone', type: 'char' },
  ],
});

describe('domainToSelector', () => {
  it('returns {} for an empty domain', () => {
    expect(domainToSelector(model, [])).toEqual({});
  });

  it('ANDs terms and ORs or-groups', () => {
    expect(
      domainToSelector(model, [
        { field: 'isCompany', op: '=', value: true },
        { or: [{ field: 'country', op: '=', value: 'TH' }, { field: 'country', op: '=', value: 'JP' }] },
      ]),
    ).toEqual({ $and: [{ isCompany: true }, { $or: [{ country: 'TH' }, { country: 'JP' }] }] });
  });

  it('escapes ilike text so it cannot inject a regex', () => {
    expect(domainToSelector(model, [{ field: 'name', op: 'ilike', value: 'a.*(' }])).toEqual({
      name: { $regex: 'a\\.\\*\\(', $options: 'i' },
    });
  });

  it('rejects fields that are not searchable or unknown', () => {
    expect(() => domainToSelector(model, [{ field: 'phone', op: '=', value: 'x' }])).toThrow(/not searchable/);
    expect(() => domainToSelector(model, [{ field: 'internalNotes', op: '=', value: 'x' }])).toThrow(/not searchable/);
  });

  it('rejects operator objects smuggled in as values', () => {
    expect(() => domainToSelector(model, [{ field: 'name', op: '=', value: { $ne: null } }])).toThrow(/string/);
    expect(() => domainToSelector(model, [{ field: 'credit', op: '>', value: '5' }])).toThrow(/number/);
  });

  it('rejects unknown selection values and operators', () => {
    expect(() => domainToSelector(model, [{ field: 'country', op: '=', value: 'XX' }])).toThrow(/selection/);
    expect(() => domainToSelector(model, [{ field: 'name', op: '$where' as any, value: 'x' }])).toThrow(/operator/);
  });

  it('parses dates', () => {
    const sel = domainToSelector(model, [{ field: 'createdAt', op: '>=', value: '2026-01-01T00:00:00Z' }]);
    expect(sel).toEqual({ createdAt: { $gte: new Date('2026-01-01T00:00:00Z') } });
  });

  it('limits nesting depth', () => {
    let term: any = { field: 'name', op: '=', value: 'x' };
    for (let i = 0; i < 6; i++) term = { or: [term] };
    expect(() => domainToSelector(model, [term])).toThrow(/deeply/);
  });
});

describe('sortToMongo', () => {
  it('adds _id as a tie-breaker', () => {
    expect(sortToMongo(model, [{ field: 'name', dir: 'desc' }])).toEqual({ name: -1, _id: 1 });
  });
  it('rejects unsortable fields', () => {
    expect(() => sortToMongo(model, [{ field: 'phone', dir: 'asc' }])).toThrow(/not sortable/);
  });
});

describe('normalizePaging', () => {
  it('caps the limit and clamps bad input', () => {
    expect(normalizePaging(-5, 10_000, 200)).toEqual({ offset: 0, limit: 200 });
    expect(normalizePaging(80, 40, 200)).toEqual({ offset: 80, limit: 40 });
    expect(normalizePaging('x', undefined, 200)).toEqual({ offset: 0, limit: 80 });
  });
});

describe('modelProjection', () => {
  it('includes only declared fields', () => {
    expect(Object.keys(modelProjection(model))).not.toContain('internalNotes');
  });
});
