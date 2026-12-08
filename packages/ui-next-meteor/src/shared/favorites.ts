import type { Operator } from './query';
import type { Facet } from './search';

/**
 * A saved search ("favorite" in Odoo): the facets of the search bar, saved by
 * one user for one list. Favorites are private to their owner.
 */
export interface Favorite {
  _id: string;
  name: string;
  /** Model name the favorite belongs to. */
  model: string;
  /** Which list of that model, when an app has several. Default "default". */
  key: string;
  facets: Facet[];
  /** Applied when the list opens. At most one per list and owner. */
  isDefault: boolean;
  createdAt: Date;
}

export const favoritesMethods = {
  list: 'ui-next.favorites.list',
  save: 'ui-next.favorites.save',
  remove: 'ui-next.favorites.remove',
};

export const FAVORITE_LIMITS = {
  name: 100,
  key: 100,
  /** Largest JSON size of the saved facets. */
  facetsBytes: 20_000,
  perList: 100,
};

const OPERATORS: ReadonlyArray<Operator> = ['=', '!=', '>', '>=', '<', '<=', 'in', 'not in', 'ilike', 'set', 'not set'];

const isStr = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
const isStrArray = (x: unknown): x is string[] => Array.isArray(x) && x.length <= 50 && x.every((s) => isStr(s));
const isPlainValue = (x: unknown): boolean =>
  x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x));

/**
 * Checks the shape of saved facets. Their content is checked again by the
 * server like any search (searchable fields only) when the favorite is used.
 */
export function isValidFacets(facets: unknown): facets is Facet[] {
  if (!Array.isArray(facets) || facets.length > 50) return false;
  let size: number;
  try {
    size = JSON.stringify(facets).length;
  } catch {
    return false;
  }
  if (size > FAVORITE_LIMITS.facetsBytes) return false;
  return facets.every((f: any) => {
    if (!f || typeof f !== 'object') return false;
    switch (f.type) {
      case 'field':
        return (
          isStr(f.field) &&
          Array.isArray(f.values) &&
          f.values.length > 0 &&
          f.values.length <= 50 &&
          f.values.every(
            (v: any) =>
              v &&
              typeof v === 'object' &&
              typeof v.label === 'string' &&
              v.label.length <= 500 &&
              OPERATORS.includes(v.op) &&
              (isPlainValue(v.value) || (Array.isArray(v.value) && v.value.length <= 100 && v.value.every(isPlainValue))),
          )
        );
      case 'filter':
        return isStr(f.group) && isStrArray(f.names) && f.names.length > 0;
      case 'groupBy':
        return isStrArray(f.fields) && f.fields.length > 0;
      case 'custom':
        return typeof f.label === 'string' && f.label.length <= 1000 && Array.isArray(f.domain) && f.domain.length > 0 && f.domain.length <= 50;
      default:
        return false;
    }
  });
}

/** Facets compare equal when they would save the same favorite. */
export function sameFacets(a: Facet[], b: Facet[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
