import { useMemo } from 'react';
import type { Domain } from '../shared/query';

/**
 * `useSearch` tags its domain with how many times the search was run again with
 * the same facets (Enter in the search bar). The tag is a symbol, so it never
 * reaches the server or JSON keys, and plain domains simply have none.
 */
const SEARCH_RUN = Symbol.for('meteor-data-views.searchRun');

export function tagSearchRun(domain: Domain, run: number): Domain {
  const tagged = [...domain] as Domain;
  Object.defineProperty(tagged, SEARCH_RUN, { value: run, enumerable: false });
  return tagged;
}

export function searchRunOf(domain: Domain | undefined): number {
  return ((domain as unknown as Record<symbol, number> | undefined)?.[SEARCH_RUN]) ?? 0;
}

/**
 * The key that reloads a list or group: the caller's `refreshKey` plus the
 * search run of `domain`. Stable while neither changes.
 */
export function useReloadKey(refreshKey: unknown, domain: Domain | undefined): unknown {
  const run = searchRunOf(domain);
  return useMemo(() => (run === 0 ? refreshKey : [refreshKey, run]), [refreshKey, run]);
}
