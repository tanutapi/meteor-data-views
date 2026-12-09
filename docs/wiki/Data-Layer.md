# Data Layer

## Server: `defineListSource`

```ts
import { defineListSource } from '@tanutapi/meteor-data-views/server';

defineListSource({
  model: PartnerModel,
  collection: Partners,
  scope: (userId) => (userId ? { ownerId: userId } : null), // null = deny
  maxLimit: 200, // optional, largest page size (and group count) a client may request
  actions: { /* see Actions */ },
  write: { /* see Form View */ },
  create: { /* see Form View */ },
  live: true, // see Live Lists
});
```

Without `scope`, any logged-in user can read every record, and the server logs a warning in development. Pass `scope: (userId) => (userId ? {} : null)` if that is really what you want.

It registers, for model `res.partner`:

| Name | Kind | Purpose |
| --- | --- | --- |
| `mdv.res.partner.search` | method | Total count and `_id`s of one page |
| `mdv.res.partner.byIds` | publication | The records with those ids, declared fields only |
| `mdv.res.partner.groups` | method | Group rows and counts (Mongo aggregation) |
| `mdv.res.partner.action` | method | Runs a model action, see [[Actions]] |
| `mdv.res.partner.write` / `.create` | methods | Form saves, when `write` / `create` are set, see [[Form View]] |
| `mdv.res.partner.live` | publication | Change signals for live lists, when `live` is set, see [[Live Lists]] |

Every one of them applies `scope`.

## Client: `useListSource`

```tsx
import { useListSource, type Domain } from '@tanutapi/meteor-data-views/client';

const list = useListSource(PartnerModel, Partners, {
  domain,
  sort: [{ field: 'name', dir: 'asc' }],
  limit: 80,
  enabled: true,      // false skips loading, e.g. while the list is grouped
  refreshKey,         // change it to reload, e.g. after an action
  aggregates: true,   // footer totals for aggregate fields, once per search (default true)
  live: 'auto',       // optional: true / 'auto' / 'notify', see [[Live Lists]]
});
// list.rows, list.total, list.aggregates, list.offset, list.limit, list.loading, list.error
// list.next(), list.previous(), list.setOffset(n), list.refresh()
// list.live: { mode, changed, version, polling, newIds, goneIds } when live is on
```

`useListGroups` does the same for grouped lists. `<ListView>` uses it for you.

## Domains

A domain is a list of terms that are ANDed. `{ or: [...] }` ORs its terms.

```ts
const domain: Domain = [
  { field: 'name', op: 'ilike', value: 'som' },
  { or: [
    { field: 'country', op: '=', value: 'TH' },
    { field: 'country', op: '=', value: 'JP' },
  ] },
];
```

Operators: `=`, `!=`, `>`, `>=`, `<`, `<=`, `in`, `not in`, `ilike`, `set`, `not set`.

Domains usually come from `useSearch` (see [[Search View]]) rather than being written by hand. Either way, the server only accepts `searchable` fields and checks every value's type.
