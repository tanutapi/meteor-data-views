import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Meteor } from 'meteor/meteor';
import { favoritesMethods, sameFacets, type Favorite } from '../shared/favorites';
import type { SearchModel } from './useSearch';

export interface SearchFavorites {
  favorites: Favorite[];
  loading: boolean;
  error: Meteor.Error | Error | null;
  /** The favorite whose facets match the search bar, if any. */
  active: Favorite | null;
  apply: (favorite: Favorite) => void;
  /** Saves the current search under `name` (replacing a favorite of the same name). */
  save: (name: string, options?: { isDefault?: boolean }) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export interface UseSearchFavoritesOptions {
  /** Tells apart several lists of one model. Default "default". */
  key?: string;
  /** Apply the default favorite when the list opens. Default true. */
  applyDefault?: boolean;
}

/**
 * Saved searches of the current user for one list. Pass the result to
 * `<SearchView favorites={...}>` to show the Favorites column.
 * Needs `defineSearchFavorites()` on the server.
 */
export function useSearchFavorites(search: SearchModel, options: UseSearchFavoritesOptions = {}): SearchFavorites {
  const { key = 'default', applyDefault = true } = options;
  const model = search.model.name;
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Meteor.Error | Error | null>(null);
  const initialFacets = useRef(search.facets);
  const defaultApplied = useRef(false);

  const load = useCallback(async () => {
    try {
      const list: Favorite[] = await Meteor.callAsync(favoritesMethods.list, model, key);
      setFavorites(list);
      setError(null);
      return list;
    } catch (e) {
      setError(e as Error);
      return null;
    } finally {
      setLoading(false);
    }
  }, [model, key]);

  const { facets, setFacets } = search;
  const facetsRef = useRef(facets);
  facetsRef.current = facets;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load().then((list) => {
      if (cancelled || !list || !applyDefault || defaultApplied.current) return;
      defaultApplied.current = true;
      const def = list.find((f) => f.isDefault);
      // Only when the user hasn't touched the search bar while we were loading.
      if (def && sameFacets(facetsRef.current, initialFacets.current)) setFacets(def.facets);
    });
    return () => {
      cancelled = true;
    };
  }, [load, applyDefault, setFacets]);

  const active = useMemo(() => favorites.find((f) => sameFacets(f.facets, facets)) ?? null, [favorites, facets]);

  const save = useCallback(
    async (name: string, opts: { isDefault?: boolean } = {}) => {
      await Meteor.callAsync(favoritesMethods.save, {
        model,
        key,
        name,
        facets: facetsRef.current,
        isDefault: !!opts.isDefault,
      });
      await load();
    },
    [model, key, load],
  );

  const remove = useCallback(
    async (id: string) => {
      setFavorites((list) => list.filter((f) => f._id !== id));
      await Meteor.callAsync(favoritesMethods.remove, id);
      await load();
    },
    [load],
  );

  const apply = useCallback((favorite: Favorite) => setFacets(favorite.facets), [setFacets]);

  return { favorites, loading, error, active, apply, save, remove };
}
