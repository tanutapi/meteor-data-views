import { useCallback, useMemo, useState } from 'react';
import type { ModelDef } from '../shared/model';
import type { Domain } from '../shared/query';
import {
  addCustomFilter,
  addFieldValue,
  facetsGroupBy,
  facetsToDomain,
  removeFacet,
  toggleDateOption,
  toggleFilter,
  toggleGroupBy,
  type Facet,
  type FieldFacetValue,
  type SearchSpec,
} from '../shared/search';
import { tagSearchRun } from './searchRun';

export interface UseSearchOptions {
  /** Filters active when the view opens, by name (Odoo's `search_default_*`). */
  defaultFilters?: string[];
  /** Group-bys active when the view opens. */
  defaultGroupBy?: string[];
}

export interface SearchModel {
  model: ModelDef;
  spec: SearchSpec;
  facets: Facet[];
  /** Domain to pass to `useListSource`. Stable while facets don't change. */
  domain: Domain;
  groupBy: string[];
  setFacets: (facets: Facet[]) => void;
  addFieldValue: (field: string, value: FieldFacetValue) => void;
  toggleFilter: (name: string) => void;
  toggleGroupBy: (field: string) => void;
  /** Toggles a month/quarter/year option (`month:12`, `quarter:2`, `year:2026`) of a date filter. */
  toggleDateOption: (name: string, optionId: string) => void;
  /** Adds a custom filter facet (from "Add Custom Filter"). */
  addCustomFilter: (filter: { label: string; domain: Domain }) => void;
  removeFacet: (index: number) => void;
  clear: () => void;
  /**
   * Goes up each time the search is run again with the same facets (Enter in
   * the search bar). Lists given `search.domain` reload by themselves.
   */
  refreshKey: number;
  /** Runs the current search again, like Enter in the search bar. */
  refresh: () => void;
}

/** State behind a `<SearchView>`: the active facets and the domain they produce. */
export function useSearch(model: ModelDef, spec: SearchSpec, options: UseSearchOptions = {}): SearchModel {
  const [facets, setFacets] = useState<Facet[]>(() => {
    let f: Facet[] = [];
    for (const name of options.defaultFilters ?? []) f = toggleFilter(f, spec, name);
    for (const field of options.defaultGroupBy ?? []) f = toggleGroupBy(f, field);
    return f;
  });

  const [refreshKey, setRefreshKey] = useState(0);
  // A new domain (same content, tagged with the run) on every refresh, so lists
  // and groups given `search.domain` reload without extra wiring.
  const domain = useMemo(() => tagSearchRun(facetsToDomain(spec, facets), refreshKey), [spec, facets, refreshKey]);
  const groupBy = useMemo(() => facetsGroupBy(facets), [facets]);

  const actions = {
    addFieldValue: useCallback((field: string, value: FieldFacetValue) => setFacets((f) => addFieldValue(f, field, value)), []),
    toggleFilter: useCallback((name: string) => setFacets((f) => toggleFilter(f, spec, name)), [spec]),
    toggleGroupBy: useCallback((field: string) => setFacets((f) => toggleGroupBy(f, field)), []),
    toggleDateOption: useCallback(
      (name: string, optionId: string) => setFacets((f) => toggleDateOption(f, spec, name, optionId, new Date())),
      [spec],
    ),
    addCustomFilter: useCallback(
      (filter: { label: string; domain: Domain }) => setFacets((f) => addCustomFilter(f, filter)),
      [],
    ),
    removeFacet: useCallback((index: number) => setFacets((f) => removeFacet(f, index)), []),
    clear: useCallback(() => setFacets([]), []),
    refresh: useCallback(() => setRefreshKey((k) => k + 1), []),
  };

  return { model, spec, facets, domain, groupBy, setFacets, refreshKey, ...actions };
}
