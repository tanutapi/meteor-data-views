# @tanutapi/meteor-data-views

Odoo-style data views for **Meteor 3 + React**: a search view, a list view, actions on
selected rows and a form view, modelled on Odoo 20's
[view architectures](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html).

![Contacts list view with control panel: title, search bar and pager above a sortable list](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/list-flat.png?raw=true)

**Documentation: [wiki](https://github.com/tanutapi/meteor-data-views/wiki)** ·
[Source and demo app](https://github.com/tanutapi/meteor-data-views)

## Install

```sh
meteor npm install @tanutapi/meteor-data-views
meteor add react-meteor-data check
```

Needs Meteor 3 and React 18 or later.

## Features

- **Search view**: field search with autocomplete, preset and date filters, custom filters,
  group-by, removable facets, saved favorites per user.
- **List view**: sorting, Odoo pager, row selection, nested grouping, group sums and footer
  totals, optional columns, sticky header and pinned columns.
- **Actions** on selected rows or on the whole search, declared on the model and run on the
  server, with optional input dialogs (wizards) including passwords and relation pickers, file
  downloads (CSV or Excel), and actions that need no selection (e.g. Export all).
- **Fields**: text, numbers, dates, selection, many2one and tags relations, images, dotted
  paths into embedded documents, virtual fields, presence-only fields (filter on "is set"
  without publishing) and search-only fields (filter on data from other collections).
- **Form view**: always editable like Odoo 20, record pager, statusbar, notebook, smart
  buttons, ribbons, server-side write and create checks (or your own save handlers), discard
  guard (no auto-save), URL per record.
- **Safe by default**: pages load as ids then subscribe, so they don't jump; only fields
  declared on the model can be searched, sorted, edited or published; a `scope(userId)`
  applies to every endpoint.
- Light and dark themes, phone layout, no CSS framework needed.

## Entry points

| Import | Contents |
| --- | --- |
| `@tanutapi/meteor-data-views` | Shared: `defineModel`, field helpers, domain, sort and search types. |
| `@tanutapi/meteor-data-views/client` | React hooks and components (`useListSource`, `useSearch`, `<SearchView>`, `<ListView>`, `<FormView>`, ...). |
| `@tanutapi/meteor-data-views/server` | `defineListSource`, `defineSearchFavorites`. |
| `@tanutapi/meteor-data-views/styles.css` | The stylesheet, themed with `--mdv-*` CSS variables. |

## Quick start

```ts
// shared: imports/api/partners.ts
import { defineModel } from '@tanutapi/meteor-data-views';

export const PartnerModel = defineModel({
  name: 'res.partner',
  label: 'Contacts',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'country', type: 'selection', searchable: true,
      selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
  ],
});
```

```ts
// server
import { defineListSource } from '@tanutapi/meteor-data-views/server';

defineListSource({
  model: PartnerModel,
  collection: Partners,
  scope: (userId) => (userId ? { ownerId: userId } : null), // null = deny
});
```

```tsx
// client
import '@tanutapi/meteor-data-views/styles.css';
import { ControlPanel, ListView, Pager, SearchView, useListSource, useSearch } from '@tanutapi/meteor-data-views/client';

const search = useSearch(PartnerModel, { fields: [{ field: 'name' }, { field: 'country' }] });
const list = useListSource(PartnerModel, Partners, { domain: search.domain });

<ControlPanel
  title="Contacts"
  search={<SearchView search={search} />}
  pager={<Pager offset={list.offset} limit={list.limit} total={list.total} onChange={list.setOffset} />}
/>
<ListView model={PartnerModel} collection={Partners} list={list} columns={['name', 'country']} />
```

The full walk-through is in [Getting Started](https://github.com/tanutapi/meteor-data-views/wiki/Getting-Started).

## Changelog

See [CHANGELOG.md](https://github.com/tanutapi/meteor-data-views/blob/main/CHANGELOG.md) for what changed in each version. Entries marked **Requires app change** need a change in your app code.

## License

MIT
