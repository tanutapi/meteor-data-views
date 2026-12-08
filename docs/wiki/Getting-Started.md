# Getting Started

## Install

The library is one npm package, [`@tanutapi/meteor-data-views`](https://www.npmjs.com/package/@tanutapi/meteor-data-views). Its source is in `packages/meteor-data-views`.

```sh
meteor npm install @tanutapi/meteor-data-views
meteor add react-meteor-data check
```

It needs Meteor 3 and React 18 or later. React is a peer dependency, so the app's own copy is used. The Meteor packages `meteor`, `mongo`, `check` and `react-meteor-data` are imported as `meteor/*` at runtime; `meteor` and `mongo` come with every app.

The demo app in this repository installs the library from the folder instead (see [[Development]]).

## Entry points

Server code never ships to the browser, because each side has its own entry point:

| Import | Contents |
| --- | --- |
| `@tanutapi/meteor-data-views` | Shared: `defineModel`, field helpers, domain, sort and search types. |
| `@tanutapi/meteor-data-views/client` | React hooks and components: `useListSource`, `useListGroups`, `useSearch`, `useSearchFavorites`, `useListSelection`, `<SearchView>`, `<ListView>`, `<Pager>`, `<ControlPanel>`, `<SelectionActions>`, `<FormView>` and its layout parts, `useFormRecord`, `setTheme`. Also re-exports the shared entry. |
| `@tanutapi/meteor-data-views/server` | `defineListSource`, `defineSearchFavorites`. |
| `@tanutapi/meteor-data-views/styles.css` | Odoo-style CSS with light and dark themes, themed with `--uin-*` CSS variables. No Bootstrap needed. |

## A list screen in five steps

**1. Describe the model** in shared code. Only fields listed here can be searched, sorted or sent to the browser. See [[Models and Fields]].

```ts
// imports/api/partners.ts
import { Mongo } from 'meteor/mongo';
import { defineModel } from '@tanutapi/meteor-data-views';

export const Partners = new Mongo.Collection<Partner>('partners');

export const PartnerModel = defineModel({
  name: 'res.partner',
  label: 'Contacts',
  fields: [
    { name: 'name', type: 'char', searchable: true, sortable: true },
    { name: 'email', type: 'char', searchable: true },
    { name: 'country', type: 'selection', searchable: true,
      selection: [['TH', 'Thailand'], ['JP', 'Japan']] },
    { name: 'credit', type: 'monetary', sortable: true, aggregate: 'sum' },
  ],
});
```

**2. Register the list source** on the server. See [[Data Layer]].

```ts
import { defineListSource } from '@tanutapi/meteor-data-views/server';

defineListSource({
  model: PartnerModel,
  collection: Partners,
  scope: (userId) => (userId ? { ownerId: userId } : null), // null = deny
});
```

**3. Describe the search.** See [[Search View]].

```ts
import type { SearchSpec } from '@tanutapi/meteor-data-views';

export const partnerSearch: SearchSpec = {
  fields: [{ field: 'name' }, { field: 'email' }, { field: 'country' }],
  filters: [],
  groupBy: [{ field: 'country' }],
};
```

**4. Load the styles once**, for example in `client/main.tsx`:

```ts
import '@tanutapi/meteor-data-views/styles.css';
```

**5. Put the screen together.** See [[List View]].

```tsx
import { ControlPanel, ListView, Pager, SearchView, useListSource, useSearch } from '@tanutapi/meteor-data-views/client';

export function Contacts() {
  const search = useSearch(PartnerModel, partnerSearch);
  const [sort, setSort] = useState<SortSpec>([{ field: 'name', dir: 'asc' }]);
  const grouped = search.groupBy.length > 0;
  const list = useListSource(PartnerModel, Partners, { domain: search.domain, sort, enabled: !grouped });

  return (
    <>
      <ControlPanel
        title="Contacts"
        search={<SearchView search={search} />}
        pager={!grouped && <Pager offset={list.offset} limit={list.limit} total={list.total} onChange={list.setOffset} />}
      />
      <ListView
        model={PartnerModel}
        collection={Partners}
        list={list}
        columns={[{ field: 'name', sticky: true }, 'email', 'country', 'credit']}
        domain={search.domain}
        groupBy={search.groupBy}
        sort={sort}
        onSortChange={setSort}
      />
    </>
  );
}
```

From here, add [[Actions]] on selected rows, a [[Form View]] to open records, and [[Favorites]].

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/meteor-data-views` | The library (TypeScript, built with tsup to `dist/`). |
| `examples/demo` | Meteor 3.6.2 + React app using the library, with 5,000 seeded contacts. Every feature in this wiki is wired up there. |
