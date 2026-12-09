import { describe, expect, it } from 'vitest';
import { searchRunOf, tagSearchRun } from './searchRun';
import type { Domain } from '../shared/query';

describe('search run tag', () => {
  const domain = [{ field: 'name', op: 'ilike', value: 'a' }] as unknown as Domain;

  it('tags a copy and leaves the original alone', () => {
    const tagged = tagSearchRun(domain, 3);
    expect(tagged).not.toBe(domain);
    expect(searchRunOf(tagged)).toBe(3);
    expect(searchRunOf(domain)).toBe(0);
  });

  it('never shows up in JSON or keys', () => {
    const tagged = tagSearchRun(domain, 2);
    expect(JSON.stringify(tagged)).toBe(JSON.stringify(domain));
    expect(Object.keys(tagged)).toEqual(Object.keys(domain));
  });

  it('can tag a frozen or empty domain', () => {
    expect(searchRunOf(tagSearchRun(Object.freeze([]) as unknown as Domain, 1))).toBe(1);
    expect(searchRunOf(undefined)).toBe(0);
  });
});
