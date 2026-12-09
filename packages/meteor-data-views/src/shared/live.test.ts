import { describe, expect, it } from 'vitest';
import { defineModel } from './model';
import { isLiveKey, liveWatchedFields, livePublicationName, normalizeLiveMode } from './live';

const model = defineModel({
  name: 'res.partner',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'notes', type: 'text' },
    { name: 'secret', type: 'char' },
    { name: 'country', type: 'selection', searchable: true, selection: [['TH', 'Thailand']] },
    { name: 'credit', type: 'monetary', aggregate: 'sum' },
    { name: 'bio', type: 'text', searchable: true },
  ],
});

describe('live helpers', () => {
  it('names the publication after the model', () => {
    expect(livePublicationName(model)).toBe('ui-next.res.partner.live');
  });

  it('watches only fields that can move rows or totals', () => {
    expect(liveWatchedFields(model)).toEqual({ _id: 1, name: 1, country: 1, credit: 1 });
  });

  it('normalizes the live option', () => {
    expect(normalizeLiveMode(undefined)).toBeNull();
    expect(normalizeLiveMode(false)).toBeNull();
    expect(normalizeLiveMode(true)).toBe('auto');
    expect(normalizeLiveMode('auto')).toBe('auto');
    expect(normalizeLiveMode('notify')).toBe('notify');
  });

  it('accepts only plain random keys', () => {
    expect(isLiveKey('abcDEF12_-')).toBe(true);
    expect(isLiveKey('short')).toBe(false);
    expect(isLiveKey('$where1234')).toBe(false);
    expect(isLiveKey(42)).toBe(false);
    expect(isLiveKey('x'.repeat(65))).toBe(false);
  });
});
