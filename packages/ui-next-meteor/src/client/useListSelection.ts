import { useCallback, useMemo, useState } from 'react';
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

/** Selection state for a list, including Odoo's "Select all N" mode. */
export function useListSelection(): ListSelection {
  const [ids, setIdsState] = useState<string[]>([]);
  const [allSelected, setAllSelected] = useState(false);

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
