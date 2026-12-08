# UI Next for Meteor

Odoo-style data components for **Meteor 3.6 + React**. The first two are the
**search view** (the search bar at the top with filters, group-by and facets) and the
**list view** (sortable, paginated table), modelled on Odoo's
[search](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html#search)
and [list](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html#list)
view architectures.

![Demo app: the data-layer test page listing 5,000 seeded contacts, sorted by name, with search and an Odoo-style pager](docs/screenshots/demo-list.png)

_The demo app today: the step 2 test page for the data layer (search by name, click a
header to sort, page through 80 rows at a time). The real search and list views replace it._

## Roadmap

| # | Step | Status |
| --- | --- | --- |
| 1 | Repo setup: library package + Meteor demo app with seeded data | Done |
| 2 | Data layer: search method returns page ids, publication by ids | Done (unit tested, verified in the demo app) |
| 3 | Search view: field search, preset filters, group-by, removable facets | Next |
| 4 | List view: columns from the model, click-to-sort, row selection, Odoo pager (`1-80 / 1,234`) | Planned |
| - | Later: grouped rows, inline editing, form and kanban views | Ideas |

## Design decisions

- **Pagination that doesn't jump.** A list loads in two steps:
  1. A **method** takes the search domain, sort, offset and limit, and returns the total
     count plus the `_id`s of the rows on the current page.
  2. The client **subscribes** to exactly those `_id`s.

  Rows on the page stay reactive (edits show at once, deleted rows drop out), but records
  created by others don't shift the page. They appear after **Refresh** or a page change.
- **Changing a filter or sort goes back to page 1.**
- **Secrets stay secret.** Each model field is opted in with `searchable` and `sortable`.
  The server rejects filters or sorts on any other field, type-checks every value, escapes
  text search, and caps domain size and page size. The publication only sends fields
  declared on the model.
- **Permissions on both endpoints.** A `scope(userId)` function returns the Mongo selector
  a user may read (or `null` to deny). The method and the publication both apply it.
- **Easy to reuse.** One npm package, `ui-next-meteor`, with separate entry points so server
  code never ships to the browser.

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/ui-next-meteor` | The library (TypeScript, built with tsup to `dist/`). |
| `examples/demo` | Meteor 3.6.2 + React app using the library, with 5,000 seeded contacts. |

Entry points:

| Import | Contents |
| --- | --- |
| `ui-next-meteor` | Shared: `defineModel`, field helpers, domain and sort types. |
| `ui-next-meteor/client` | React hooks and components (`useListSource`; search and list views to come). |
| `ui-next-meteor/server` | `defineListSource`. |

## Usage

### 1. Describe the model (shared code)

```ts
// imports/api/partners.ts
import { Mongo } from 'meteor/mongo';
import { defineModel } from 'ui-next-meteor';

export const Partners = new Mongo.Collection<Partner>('partners');

export const PartnerModel = defineModel({
  name: 'res.partner',
  label: 'Contacts',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'country', type: 'selection', searchable: true,
      selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
    { name: 'credit', type: 'monetary', sortable: true },
    { name: 'createdAt', type: 'datetime', label: 'Created on', sortable: true },
    // internalNotes is not listed, so it can't be searched, sorted or published.
  ],
});
```

Field types: `char`, `text`, `integer`, `float`, `monetary`, `boolean`, `date`,
`datetime`, `selection`.

### 2. Register the list source (server)

```ts
import { defineListSource } from 'ui-next-meteor/server';

defineListSource({
  model: PartnerModel,
  collection: Partners,
  scope: (userId) => (userId ? { ownerId: userId } : null), // null = deny
  maxLimit: 200, // optional, largest page size a client may request
});
```

This registers method `ui-next.res.partner.search` and publication
`ui-next.res.partner.byIds`. Without `scope`, any logged-in user can read every record.

### 3. Load a page (client)

```tsx
import { useListSource, type Domain } from 'ui-next-meteor/client';

const domain: Domain = [
  { field: 'name', op: 'ilike', value: 'som' },
  { or: [
    { field: 'country', op: '=', value: 'TH' },
    { field: 'country', op: '=', value: 'JP' },
  ] },
];

const list = useListSource(PartnerModel, Partners, {
  domain,
  sort: [{ field: 'name', dir: 'asc' }],
  limit: 80,
});
// list.rows, list.total, list.offset, list.limit, list.loading, list.error
// list.next(), list.previous(), list.setOffset(n), list.refresh()
```

A domain is a list of terms that are ANDed; `{ or: [...] }` ORs its terms. Operators:
`=`, `!=`, `>`, `>=`, `<`, `<=`, `in`, `not in`, `ilike`, `set`, `not set`.

## Development

Library:

```sh
cd packages/ui-next-meteor
npm install
npm test           # vitest
npm run typecheck
npm run build      # tsup -> dist/ (or `npm run dev` to rebuild on save)
```

Demo app (build the library first):

```sh
cd examples/demo
meteor npm install
meteor run         # http://localhost:3000
```

The demo's `.npmrc` sets `install-links=true`, so npm copies the built library into
`node_modules` instead of symlinking the package folder. A symlink would pull in the
library's own dev copy of React and break hooks ("Invalid hook call"). After rebuilding
the library, run `meteor npm install` in the demo again to pick up the new `dist/`.

### Running Meteor in Claude Code cloud sessions

Claude's built-in cloud environment blocks Meteor's download hosts. Select the personal
**ui-next-meteor** environment in the project's settings (Cloud environment). It allows
`install.meteor.com`, `static.meteor.com`, `static-meteor.netdna-ssl.com`,
`packages.meteor.com` and `warehouse.meteor.com`, so `curl https://install.meteor.com/ | sh`
works there.
