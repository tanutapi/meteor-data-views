import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Domain } from '../shared/query';
import type { ActionTarget } from '../shared/actions';

export interface ListSelection {
  /** Ticked record ids (ignored while `allSelected`). */
  ids: string[];
  /** True after "Select all": the selection is every record matching the search. */
  allSelected: boolean;
  /** Replace the ticked ids; leaves "all selected" mode. */
  setIds: (ids: string[]) => void;
  selectAll: () => void;
  clear: () => void;
  /** Number of selected records, given the search total. */
  count: (total: number) => number;
  /** Target to send to an action: the ids, or the search domain after "Select all". */
  target: (domain: Domain) => ActionTarget;
  isEmpty: boolean;
}

/**
 * Selection state for a list, including Odoo's "Select all N" mode.
 *
 * Pass the search state as `resetOn` (for example `[search.domain, search.groupBy]`):
 * the selection is cleared whenever it changes, like in Odoo, so a "Select all"
 * made for one search never applies to another.
 */
export function useListSelection(resetOn?: unknown): ListSelection {
  const [ids, setIdsState] = useState<string[]>([]);
  const [allSelected, setAllSelected] = useState(false);

  const resetKey = JSON.stringify(resetOn ?? null);
  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    setAllSelected(false);
    setIdsState([]);
  }, [resetKey]);

  const setIds = useCallback((next: string[]) => {
    setAllSelected(false);
    setIdsState(next);
  }, []);
  const selectAll = useCallback(() => setAllSelected(true), []);
  const clear = useCallback(() => {
    setAllSelected(false);
    setIdsState([]);
  }, []);

  return useMemo(
    () => ({
      ids,
      allSelected,
      setIds,
      selectAll,
      clear,
      count: (total: number) => (allSelected ? total : ids.length),
      target: (domain: Domain): ActionTarget => (allSelected ? { domain } : { ids }),
      isEmpty: !allSelected && ids.length === 0,
    }),
    [ids, allSelected, setIds, selectAll, clear],
  );
}
