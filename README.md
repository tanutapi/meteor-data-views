# meteor-data-views

[![npm](https://img.shields.io/npm/v/@tanutapi/meteor-data-views)](https://www.npmjs.com/package/@tanutapi/meteor-data-views)

Odoo-style data components for **Meteor 3.6 + React**: a search view, a list view, actions
on selected rows and a form view, modelled on Odoo 20's
[view architectures](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html).

![Contacts list view with control panel: title, search bar and pager above a sortable list](docs/screenshots/list-flat.png)

_The Contacts list in the Meteor 3.6.2 demo app (`examples/demo`), with 5,000 seeded
contacts in MongoDB._

**Documentation is in the [wiki](https://github.com/tanutapi/meteor-data-views/wiki).**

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

## Install

```sh
meteor npm install @tanutapi/meteor-data-views
meteor add react-meteor-data check   # Meteor packages the library imports
```

Needs Meteor 3 and React 18 or later.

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

## Run the demo

```sh
cd packages/meteor-data-views && npm install && npm run build
cd ../../examples/demo && meteor npm install && meteor run   # http://localhost:3000
```

See [Development](https://github.com/tanutapi/meteor-data-views/wiki/Development) for tests, refreshing the library in the demo, and
running Meteor in Claude Code cloud sessions.

## Documentation

| Page | Covers |
| --- | --- |
| [Getting Started](https://github.com/tanutapi/meteor-data-views/wiki/Getting-Started) | Install, entry points, a list screen in five steps |
| [Design Decisions](https://github.com/tanutapi/meteor-data-views/wiki/Design-Decisions) | Pagination, field and permission checks |
| [Models and Fields](https://github.com/tanutapi/meteor-data-views/wiki/Models-and-Fields) | `defineModel`, field types and options |
| [Data Layer](https://github.com/tanutapi/meteor-data-views/wiki/Data-Layer) | `defineListSource`, `useListSource`, domains |
| [Search View](https://github.com/tanutapi/meteor-data-views/wiki/Search-View) | Search spec, date filters, custom filters |
| [Favorites](https://github.com/tanutapi/meteor-data-views/wiki/Favorites) | Saved searches per user |
| [List View](https://github.com/tanutapi/meteor-data-views/wiki/List-View) | Columns, sorting, pager, grouping, totals, optional columns |
| [Actions](https://github.com/tanutapi/meteor-data-views/wiki/Actions) | Selection bar, ⚙ Actions menu, server handlers |
| [Form View](https://github.com/tanutapi/meteor-data-views/wiki/Form-View) | Editing and creating records |
| [Routing](https://github.com/tanutapi/meteor-data-views/wiki/Routing) | URLs per record, guarding the back button |
| [Theming and Phones](https://github.com/tanutapi/meteor-data-views/wiki/Theming-and-Phones) | Dark mode, `setTheme`, CSS variables, phone layout |
| [Development](https://github.com/tanutapi/meteor-data-views/wiki/Development) | Building, testing and running the demo |

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/meteor-data-views` | The library (TypeScript, built with tsup to `dist/`). |
| `examples/demo` | Meteor 3.6.2 + React app using the library, with 5,000 seeded contacts. |
| `docs/wiki` | Source of the [wiki](https://github.com/tanutapi/meteor-data-views/wiki), published on every push to `main`. |
| `docs/screenshots` | Screenshots used here and in the wiki. |
