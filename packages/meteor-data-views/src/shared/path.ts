/**
 * Field names may be dotted paths into embedded documents, e.g. `profile.name`.
 * Mongo already understands them in selectors, sorts, projections and `$set`;
 * these helpers read and build such values on plain JS objects.
 */

const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Whether `name` is a field path the package accepts: non-empty segments that
 * don't start with `$`, aren't array indexes and can't reach an object prototype.
 */
export function isValidFieldPath(name: string): boolean {
  if (typeof name !== 'string' || name === '') return false;
  return name.split('.').every(
    (seg) => seg !== '' && !seg.startsWith('$') && !/^\d+$/.test(seg) && !FORBIDDEN_SEGMENTS.has(seg),
  );
}

/** Whether one of the two paths is the other or an ancestor of it (`a` and `a.b`). */
export function pathsOverlap(a: string, b: string): boolean {
  return a === b || a.startsWith(b + '.') || b.startsWith(a + '.');
}

/** Value at a dotted path, or undefined when any step is missing. */
export function getPath(doc: unknown, path: string): unknown {
  if (!path.includes('.')) {
    return doc !== null && typeof doc === 'object' && Object.prototype.hasOwnProperty.call(doc, path)
      ? (doc as Record<string, unknown>)[path]
      : undefined;
  }
  let cur: unknown = doc;
  for (const seg of path.split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

/**
 * Turns `{ 'profile.name': 'A', age: 3 }` into `{ profile: { name: 'A' }, age: 3 }`,
 * for inserts (Mongo refuses dotted keys in a new document). Keys must already
 * be valid field paths.
 */
export function expandPaths(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!isValidFieldPath(key) && key !== '_id') throw new Error(`meteor-data-views: invalid field path "${key}"`);
    const segs = key.split('.');
    let cur = out;
    for (const seg of segs.slice(0, -1)) {
      const next = cur[seg];
      if (next === null || typeof next !== 'object' || Array.isArray(next) || next instanceof Date) {
        cur[seg] = {};
      }
      cur = cur[seg] as Record<string, unknown>;
    }
    cur[segs[segs.length - 1]] = value;
  }
  return out;
}

function clonePlain(value: unknown): unknown {
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(clonePlain);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = clonePlain(v);
    return out;
  }
  return value;
}

/**
 * A copy of `doc` with each dotted key of `values` set, like Mongo's `$set`
 * (missing parents become objects). Used to check a change against `scope`
 * before saving it. Keys must already be valid field paths.
 */
export function withPathsSet(doc: Record<string, unknown>, values: Record<string, unknown>): Record<string, unknown> {
  const out = clonePlain(doc) as Record<string, unknown>;
  for (const [key, value] of Object.entries(values)) {
    if (!isValidFieldPath(key)) throw new Error(`meteor-data-views: invalid field path "${key}"`);
    const segs = key.split('.');
    let cur = out;
    for (const seg of segs.slice(0, -1)) {
      const next = Object.prototype.hasOwnProperty.call(cur, seg) ? cur[seg] : undefined;
      if (next === null || typeof next !== 'object' || Array.isArray(next) || next instanceof Date) cur[seg] = {};
      cur = cur[seg] as Record<string, unknown>;
    }
    cur[segs[segs.length - 1]] = clonePlain(value);
  }
  return out;
}
