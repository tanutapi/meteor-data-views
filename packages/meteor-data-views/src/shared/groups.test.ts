import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { domainToSelector } from './query';
import { groupKeyDomain, groupKeyLabel, groupPipeline, isGroupable } from './groups';
import { formatValue } from './format';
import { parsePagerRange } from '../client/Pager';

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'name', type: 'char', searchable: true },
    { name: 'credit', type: 'monetary', searchable: true },
    { name: 'isCompany', type: 'boolean', searchable: true },
    { name: 'country', type: 'selection', searchable: true, selection: [['TH', 'Thailand']] },
    { name: 'createdAt', type: 'datetime', searchable: true },
    { name: 'phone', type: 'char' },
  ],
});

describe('grouping', () => {
  it('only groups on searchable fields of groupable types', () => {
    expect(isGroupable(model.fields.find((f) => f.name === 'country'))).toBe(true);
    expect(isGroupable(model.fields.find((f) => f.name === 'credit'))).toBe(false);
    expect(isGroupable(model.fields.find((f) => f.name === 'phone'))).toBe(false);
    expect(() => groupPipeline(model, {}, 'phone', 80)).toThrow(/grouped/);
    expect(() => groupPipeline(model, {}, 'internalNotes', 80)).toThrow(/grouped/);
  });

  it('builds a count pipeline with a group limit', () => {
    const p = groupPipeline(model, { isCompany: true }, 'country', 50);
    expect(p[0]).toEqual({ $match: { isCompany: true } });
    expect(p[1]).toEqual({
      $group: {
        _id: { $cond: [{ $in: [{ $ifNull: ['$country', null] }, [null, '']] }, null, '$country'] },
        count: { $sum: 1 },
      },
    });
    expect(JSON.stringify(p[2])).toContain('"$limit":50');
  });

  it('groups dates by month', () => {
    expect(JSON.stringify(groupPipeline(model, {}, 'createdAt', 80)[1])).toContain('%Y-%m');
  });

  it('turns a group key back into a domain the server accepts', () => {
    expect(groupKeyDomain(model, 'country', 'TH')).toEqual([{ field: 'country', op: '=', value: 'TH' }]);
    expect(groupKeyDomain(model, 'country', null)).toEqual([{ field: 'country', op: 'not set' }]);
    const month = groupKeyDomain(model, 'createdAt', '2026-12');
    expect(domainToSelector(model, month)).toEqual({
      $and: [
        { createdAt: { $gte: new Date('2026-12-01T00:00:00Z') } },
        { createdAt: { $lt: new Date('2027-01-01T00:00:00Z') } },
      ],
    });
  });

  it('labels groups', () => {
    const f = (n: string) => model.fields.find((x) => x.name === n)!;
    expect(groupKeyLabel(f('country'), 'TH')).toBe('Thailand');
    expect(groupKeyLabel(f('country'), null)).toBe('None');
    expect(groupKeyLabel(f('isCompany'), false)).toBe('No');
    expect(groupKeyLabel(f('createdAt'), '2026-03')).toBe('March 2026');
  });
});

describe('formatValue', () => {
  const f = (n: string) => model.fields.find((x) => x.name === n)!;
  it('formats by type', () => {
    expect(formatValue(f('credit'), 1234.5)).toMatch(/1.?234.50/);
    expect(formatValue(f('country'), 'TH')).toBe('Thailand');
    expect(formatValue(f('name'), undefined)).toBe('');
  });
});

describe('parsePagerRange', () => {
  it('parses ranges like Odoo', () => {
    expect(parsePagerRange('81-160', 500)).toEqual({ offset: 80, limit: 80 });
    expect(parsePagerRange('1,001', 5000)).toEqual({ offset: 1000, limit: undefined });
    expect(parsePagerRange('600', 500)).toBeNull();
    expect(parsePagerRange('20-10', 500)).toBeNull();
    expect(parsePagerRange('abc', 500)).toBeNull();
  });
});
