# Changelog

All notable changes to `@tanutapi/meteor-data-views`. Entries marked **Requires app change** only take effect after you change your app code.

## 0.6.3

- Fix: pressing Enter in the search bar now reloads the list without any wiring. Lists and grouped lists that are given `search.domain` reload by themselves, and a live "Reload" pill goes away. In 0.6.2 this only worked if the app also passed `search.refreshKey` as `refreshKey`. That still works but is no longer needed.

## 0.6.2

- Enter in the search bar re-runs the search (Odoo-style), even when no facet changed. **Requires app change** in this version: pass `search.refreshKey` to `useListSource` and `<ListView>`. Fixed in 0.6.3.

## 0.6.1

- No library changes. Tested the npm publish workflow (GitHub release → npm with provenance).

## 0.6.0

- First npm release.
- Live lists: `useListSource({ live: 'auto' | 'notify' })` with `defineListSource({ live: true })`.
- Renamed the `ui-next` / `uin` prefixes to `mdv` (methods, CSS classes, CSS variables, theme attribute).
