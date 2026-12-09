import { describe, expect, it } from 'vitest';
import { expandPaths, getPath, isValidFieldPath, pathsOverlap, withPathsSet } from './path';
import { modelProjection, domainToSelector, sortToMongo } from './query';
import { defineModel } from './model';

describe('field paths', () => {
  it('accepts plain and dotted names', () => {
    expect(isValidFieldPath('name')).toBe(true);
    expect(isValidFieldPath('profile.name')).toBe(true);
    expect(isValidFieldPath('_id')).toBe(true);
  });

  it('refuses operators, empty segments, array indexes and prototype keys', () => {
    for (const bad of ['', '$where', 'profile.$set', 'a..b', '.a', 'a.', 'emails.0.address', '__proto__', 'a.constructor', 'a.prototype']) {
      expect(isValidFieldPath(bad)).toBe(false);
    }
  });

  it('detects parent and child paths', () => {
    expect(pathsOverlap('profile', 'profile.name')).toBe(true);
    expect(pathsOverlap('profile.name', 'profile')).toBe(true);
    expect(pathsOverlap('profile.name', 'profile.surname')).toBe(false);
    expect(pathsOverlap('profile', 'profileX')).toBe(false);
  });

  it('reads nested values', () => {
    const doc = { name: 'A', profile: { name: 'B', dept: null } };
    expect(getPath(doc, 'name')).toBe('A');
    expect(getPath(doc, 'profile.name')).toBe('B');
    expect(getPath(doc, 'profile.dept')).toBeNull();
    expect(getPath(doc, 'profile.dept.x')).toBeUndefined();
    expect(getPath(doc, 'missing.x')).toBeUndefined();
    expect(getPath({}, 'toString')).toBeUndefined();
    expect(getPath({ a: {} }, 'a.constructor')).toBeUndefined();
  });

  it('expands dotted keys for inserts', () => {
    expect(expandPaths({ 'profile.name': 'A', 'profile.rank': 'B', age: 3 })).toEqual({
      profile: { name: 'A', rank: 'B' },
      age: 3,
    });
    expect(() => expandPaths({ 'a.__proto__.x': 1 })).toThrow();
  });
});

describe('models with dotted fields', () => {
  const model = defineModel({
    name: 'test.users',
    fields: [
      { name: 'username', type: 'char', searchable: true, sortable: true },
      { name: 'profile.name', type: 'char', searchable: true, sortable: true },
    ],
  });

  it('projects, filters and sorts on the dotted path', () => {
    expect(modelProjection(model)).toMatchObject({ username: 1, 'profile.name': 1 });
    expect(domainToSelector(model, [{ field: 'profile.name', op: '=', value: 'A' }])).toEqual({ 'profile.name': 'A' });
    expect(sortToMongo(model, [{ field: 'profile.name', dir: 'desc' }])).toMatchObject({ 'profile.name': -1 });
  });

  it('refuses overlapping and invalid fields', () => {
    expect(() =>
      defineModel({ name: 'x', fields: [{ name: 'profile', type: 'char' }, { name: 'profile.name', type: 'char' }] }),
    ).toThrow(/overlap/);
    expect(() => defineModel({ name: 'x', fields: [{ name: 'emails.0.address', type: 'char' }] })).toThrow(/invalid/);
  });
});

describe('withPathsSet', () => {
  it('sets plain and dotted keys on a copy, keeping siblings', () => {
    const doc = { _id: 'a', companyId: 'c1', profile: { name: 'A', role: 'x' }, when: new Date(0) };
    const out = withPathsSet(doc, { companyId: 'c2', 'profile.name': 'B', 'extra.deep': 1 });
    expect(out).toEqual({ _id: 'a', companyId: 'c2', profile: { name: 'B', role: 'x' }, extra: { deep: 1 }, when: new Date(0) });
    expect(doc.companyId).toBe('c1');
    expect(doc.profile.name).toBe('A');
  });

  it('replaces a scalar parent and refuses bad paths', () => {
    expect(withPathsSet({ profile: 'x' }, { 'profile.name': 'B' })).toEqual({ profile: { name: 'B' } });
    expect(() => withPathsSet({}, { '__proto__.polluted': 1 })).toThrow();
    expect(() => withPathsSet({}, { $where: 1 })).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
