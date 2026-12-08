# UI Next for Meteor

Odoo-style data components for **Meteor 3.6 + React**. The first two are the
**search view** (the search bar at the top with filters, group-by and facets) and the
**list view** (sortable, paginated table), modelled on Odoo's
[search](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html#search)
and [list](https://www.odoo.com/documentation/20.0/developer/reference/user_interface/view_architectures.html#list)
view architectures.

![Contacts list view with control panel: title, search bar and pager above a sortable list](docs/screenshots/list-flat.png)

_The Contacts list in the Meteor 3.6.2 demo app (`examples/demo`), with 5,000 seeded
contacts in MongoDB._

## Roadmap

| # | Step | Status |
| --- | --- | --- |
| 1 | Repo setup: library package + Meteor demo app with seeded data | Done |
| 2 | Data layer: search method returns page ids, publication by ids | Done (unit tested, verified in the demo app) |
| 3 | Search view: field search, preset filters, group-by, removable facets | Done (verified in the Meteor demo app) |
| 4 | List view: columns from the model, click-to-sort, row selection, Odoo pager (`1-80 / 1,234`), grouped rows | Done (verified in the Meteor demo app) |
| 5 | Actions on selected rows (Odoo 20 selection bar, ⚙ Actions menu, confirm dialog, Select all) | Done (verified in the Meteor demo app) |
| 6 | Phone layout and dark mode | Done (verified in the Meteor demo app; section 7 screenshots are from sample data) |
| 7 | Search and list polish: date filters, group sums and footer totals, optional columns, favorites (saved per user), custom filters | Done (verified in the Meteor demo app) |
| 8 | Form view: open, edit, create, record pager, statusbar, notebook; server write / create checks; URL routes | Done (verified in the Meteor demo app) |
| - | Later: relational fields, inline list editing, kanban view | Ideas |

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
| `ui-next-meteor/client` | React hooks and components: `useListSource`, `useListGroups`, `useSearch`, `<SearchView>`, `<ListView>`, `<Pager>`, `<ControlPanel>`, `<FormView>` and its layout parts, `useFormRecord`. |
| `ui-next-meteor/styles.css` | Odoo-style CSS with light and dark themes. Theme it with the `--uin-*` CSS variables. |
| `ui-next-meteor/server` | `defineListSource`, `defineSearchFavorites`. |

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
`datetime`, `selection`. Numeric fields can add `aggregate: 'sum' | 'avg' | 'min' | 'max'`
for group and footer totals (section 8).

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

### 4. Add the search view (client)

![Search view with filter and group-by facets, and the Filters / Group By panel open](docs/screenshots/search-panel.png)

![Search view autocomplete: typing "thai" offers "Search Name for: thai" and so on, plus "Search Country for: Thailand"](docs/screenshots/search-autocomplete.png)

Describe the search like Odoo's `<search>` arch:

```ts
import type { SearchSpec } from 'ui-next-meteor';

export const partnerSearch: SearchSpec = {
  // Typing in the box offers "Search <field> for: ..." for each of these.
  fields: [{ field: 'name' }, { field: 'email' }, { field: 'country' }],
  // Filters in the same group are ORed; different groups are ANDed.
  filters: [
    { name: 'companies', label: 'Companies', group: 'type',
      domain: [{ field: 'isCompany', op: '=', value: true }] },
    { name: 'individuals', label: 'Individuals', group: 'type',
      domain: [{ field: 'isCompany', op: '=', value: false }] },
  ],
  groupBy: [{ field: 'country' }, { field: 'city' }],
};
```

Then connect it to the list source:

```tsx
import { SearchView, useListSource, useSearch } from 'ui-next-meteor/client';
import 'ui-next-meteor/styles.css'; // once, e.g. in client/main.tsx

const search = useSearch(PartnerModel, partnerSearch, { defaultFilters: ['companies'] });
const list = useListSource(PartnerModel, Partners, { domain: search.domain });

return <SearchView search={search} />;
```

Behaviour, as in Odoo: values typed for the same field are ORed into one facet
("Name: a or b"); Backspace in an empty box removes the last facet; arrow keys and Enter
pick an autocomplete row; text fields use `ilike`, selection fields match option labels,
numeric fields match exact numbers. `search.groupBy` holds the chosen group-bys in order
(the list view will use it). Everything still goes through the server checks, so filters
can only touch `searchable` fields.

### 5. Show the list view (client)

![List view: control panel with title, search and pager above a sortable list of contacts](docs/screenshots/list-flat.png)

![Grouped list: contacts grouped by Country, then Company / Individual, with Thailand > No expanded](docs/screenshots/list-grouped.png)

_Screenshots from the Meteor demo app with seeded data._

```tsx
import { ControlPanel, ListView, Pager, SearchView, useListSource, useSearch } from 'ui-next-meteor/client';

const search = useSearch(PartnerModel, partnerSearch);
const [sort, setSort] = useState<SortSpec>([{ field: 'name', dir: 'asc' }]);
const grouped = search.groupBy.length > 0;
const list = useListSource(PartnerModel, Partners, {
  domain: search.domain,
  sort,
  enabled: !grouped, // grouped lists load each open group on its own
});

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
      columns={[{ field: 'name', sticky: true }, 'email', 'country', 'isCompany', 'credit', 'createdAt']}
      domain={search.domain}
      groupBy={search.groupBy}
      sort={sort}
      onSortChange={setSort}
      onSelectionChange={(ids) => console.log(ids)}
    />
  </>
);
```

- **Columns** format values by field type: numbers right-aligned with 2 decimals for
  `float` / `monetary`, selection labels, read-only checkboxes for booleans, local dates.
- **Sorting:** click a header of a `sortable` field to sort; click again to flip.
- **Sticky header and pinned columns:** the list scrolls inside its own area, so the
  header row stays visible. Give it a height with `maxHeight` (e.g. `maxHeight="70vh"`) or
  a flex layout (the demo uses `display: flex; height: 100vh` with the list on `flex: 1;
  min-height: 0`). Mark leading columns `{ field: 'name', sticky: true }` to pin them on
  the left when scrolling sideways; the row checkbox is pinned with them, and group labels
  stay in view too.
- **Selection:** row checkboxes plus a select-all for the current page. Pass `selection`
  to control it, or just listen with `onSelectionChange`.
- **Pager:** "1-80 / 5,000" with wrap-around previous / next. Click the range to type one,
  e.g. `81-200`; `onChange(offset, limit)` gets the new page size too.
- **Grouping:** with `groupBy`, the list shows one row per group with its record count
  (method `ui-next.<model>.groups`, a Mongo aggregation). Groups open on click and can
  nest several levels. An open group loads its records with the same ids-then-subscribe
  approach and has its own pager. Group-by fields must be `searchable` and of type
  `char`, `selection`, `boolean`, `integer`, `date` or `datetime`; dates group by month
  (UTC). At most `maxLimit` groups are listed per level.

### 6. Actions on selected rows

![Three rows selected: a "3 selected" pill, a "Set as company" button and the open Actions menu with Set as individual, Export, Duplicate and Delete](docs/screenshots/actions-menu.png)

![After "Select all": the pill reads "All 5,000 selected"](docs/screenshots/actions-select-all.png)

_Screenshots from the Meteor demo app with seeded data._

Like Odoo 20: once rows are ticked, the control panel shows a filled **"N selected"** pill
(with **→ Select all N** when the whole page is ticked and the search has more, and ✕ to
unselect), the model's button actions, and a **⚙ Actions** dropdown. After "Select all"
it reads **"All N selected"** and the action runs on the search domain instead of ids.

Actions are declared **on the model**, so every screen showing the model gets them:

```ts
export const PartnerModel = defineModel({
  name: 'res.partner',
  fields: [/* ... */],
  actions: [
    { name: 'setCompany', label: 'Set as company', icon: 'building', display: 'button' },
    { name: 'exportCsv', label: 'Export', icon: 'download' },
    { name: 'delete', label: 'Delete', icon: 'trash', group: 'edit', danger: true,
      confirm: 'Are you sure you want to delete {count} records?' },
  ],
});
```

`display: 'button'` shows it next to the pill; otherwise it goes in the ⚙ menu, where
`group` adds dividers. Icons: `trash`, `download`, `copy`, `check`, `archive`, `edit`,
`user`, `building`. `confirm` opens a modal first (`{count}` is filled in).

The server supplies one handler per declared action (startup fails if one is missing or
undeclared):

```ts
defineListSource({
  model: PartnerModel,
  collection: Partners,
  scope: (userId) => (userId ? { ownerId: userId } : null),
  actions: {
    setCompany: {
      async run({ ids }) {
        const n = await Partners.updateAsync({ _id: { $in: ids } }, { $set: { isCompany: true } }, { multi: true });
        return { message: `${n} contacts set as company` };
      },
    },
    exportCsv: { maxRecords: 10000, async run({ ids }) { /* ... */ return { download: { filename: 'contacts.csv', content } }; } },
    delete: { allowed: (userId) => isAdmin(userId), async run({ ids }) { /* ... */ } },
  },
});
```

The single method `ui-next.<model>.action` receives `{ name, target }`, where the target
is `{ ids }` or `{ domain }` ("Select all"). Before `run` is called, the target is ANDed
with `scope`, the optional `allowed(userId)` check runs, and the count is capped at
`maxRecords` (default 1,000). So `ids` only ever holds records the user can read; write
permissions beyond that belong in `run`. A handler can return `message` (shown as a
toast), `download` (saved by the browser) and `reload: false` to keep the selection.

On the client:

```tsx
const selection = useListSelection([search.domain, search.groupBy]); // cleared when the search changes
const [refreshKey, setRefreshKey] = useState(0);
const list = useListSource(PartnerModel, Partners, { domain: search.domain, sort, refreshKey });

<ControlPanel
  title="Contacts"
  actions={
    <SelectionActions
      model={PartnerModel}
      selection={selection}
      total={list.total}
      pageIds={list.rows.map((r) => r._id)}
      domain={search.domain}
      canSelectAll={!grouped}
      onDone={() => setRefreshKey((k) => k + 1)}
    />
  }
  /* search, pager */
/>
<ListView
  /* ... */
  selection={selection.ids}
  onSelectionChange={selection.setIds}
  allSelected={selection.allSelected}
  refreshKey={refreshKey}
/>
```

Screens can add browser-only actions with `extraActions={[{ name, label, run(target, count) }]}`.
In grouped lists, rows ticked inside open groups work the same way ("Select all" is off).

### 7. Dark mode and phones

<img src="docs/screenshots/dark-grouped.png" alt="Grouped contacts list in dark mode" width="640"> <img src="docs/screenshots/phone-actions-dark.png" alt="Phone, dark mode: selection pill, gear button and the actions menu as a bottom sheet" width="180"> <img src="docs/screenshots/phone-selected.png" alt="Phone, light mode: 3 selected, pager, search and list" width="180">

_Screenshots rendered in a browser with sample data._

**Dark mode** is opt-in, so an app without dark styles isn't half-darkened:

```html
<html data-uin-theme="dark">  <!-- always dark -->
<html data-uin-theme="auto">  <!-- follow the operating system -->
<html data-uin-theme="light"> <!-- default -->
```

The attribute also works on any container, to theme just part of a page. Every color is a
`--uin-*` variable (`--uin-bg`, `--uin-text`, `--uin-primary`, `--uin-page-bg`, ...), so a
brand theme is a few overrides.

To switch it from JavaScript:

```ts
import { getTheme, restoreTheme, setTheme } from 'ui-next-meteor/client';

restoreTheme('auto');                    // at startup: the saved choice, else 'auto'
setTheme('dark', { remember: true });    // switch and save it in localStorage
setTheme('light', { target: someDiv });  // theme just one container
getTheme();                              // 'light' | 'dark' | 'auto'
```

The demo has no theme button for now. Switch it from the browser console with
`uinSetTheme('dark')` (or `'light'`, `'auto'`); the choice is remembered.

**Phones** (under 768px, `SMALL_SCREEN_QUERY`): the control panel becomes two rows (title or
selection bar with the pager, then a full-width search); the title hides while rows are
selected; button actions move into the ⚙ menu, which drops its label; "Select all N" becomes
"All"; the Actions menu opens as a bottom sheet; the Filters / Group By panel stacks its
columns; and the list keeps scrolling sideways with pinned columns. `useIsSmall()` is
exported for apps that want the same breakpoint.

### 8. Date filters, totals, optional columns, favorites and custom filters

![Filters panel with "Created on" expanded into months, quarters and years; December 2026 picked, 100 contacts](docs/screenshots/date-filter.png)

![Contacts grouped by Country with the credit sum on each group row and the overall total in the footer](docs/screenshots/grouped-sums.png)

![Add Custom Filter dialog: match any of Name contains "som", Credit > 500](docs/screenshots/custom-filter.png)

![Favorites column with a saved default search "Som or big credit" applied](docs/screenshots/favorites.png)

_Screenshots from the Meteor demo app with seeded data._

**Date filters.** A filter with `date` instead of `domain` offers months, quarters and
years, like Odoo's date filters:

```ts
filters: [
  // ...
  { name: 'created', label: 'Created on', date: 'createdAt' },
],
```

The item expands into the current month and the two before it, Q1 to Q4, and the current
year and the two before it. Months and quarters combine with the chosen years
("Created on: Q2 2026 or December 2026"); picking a month alone also picks this year, and
unticking the last year clears the filter. Periods use the browser's time zone. The field
must be `searchable`.

**Group sums and footer totals.** Give a numeric field an aggregate:

```ts
{ name: 'credit', type: 'monetary', searchable: true, aggregate: 'sum' },
```

Group rows then show each group's total in that column, and the list gets a footer row
with the total of the whole search (not just the page), kept in view at the bottom of the
scroll area. Totals are computed on the server with the same `scope` as the list. The flat
list asks for them once per search, not on every page change.

**Optional columns.** Mark columns the user may hide or show:

```tsx
columns={[
  { field: 'name', sticky: true },
  'email',
  { field: 'phone', optional: 'show' },     // shown until hidden
  { field: 'isCompany', optional: 'hide' }, // hidden until shown
]}
```

A sliders button at the end of the header opens the column menu. Choices are remembered in
`localStorage` per model (or per `columnsKey` when one model has several lists).

**Favorites (saved searches).** Each user saves the current search bar under a name, and can
mark one as the default that applies when the list opens. Favorites are stored on the
server, private to their owner:

```ts
// server
import { defineSearchFavorites } from 'ui-next-meteor/server';
defineSearchFavorites(); // collection `ui_next_favorites`, owner = logged-in user
```

```tsx
// client
const search = useSearch(PartnerModel, partnerSearch);
const favorites = useSearchFavorites(search); // { key: 'other-list' } for a second list
<SearchView search={search} favorites={favorites} />
```

The panel gets a ★ Favorites column: click a favorite to apply it (it shows a tick while
the search matches it), "Save current search" to save, × to delete. Saving under an existing
name replaces it. The server checks the shape and size of what is saved, and the saved
search goes through the usual field checks when it runs. Options: `collection` to use your
own, and `owner(userId)` to decide whose favorites a caller gets (the demo, which has no
accounts, uses one shared owner).

**Custom filters.** "Add Custom Filter" at the bottom of the Filters column opens a dialog
of rules (field, operator, value) with "Match all / any of the following rules". Only
`searchable` fields are offered, operators depend on the field type, and the result is a
facet such as `Name contains "som" or Credit > 500.00`. Turn it off with
`<SearchView customFilters={false} />`.

### 9. Form view (open, edit and create records)

![Contact form: breadcrumb, save and discard icons, record pager, statusbar, two-column groups and notebook tabs](docs/screenshots/form-dirty.png)

![Leaving a record with unsaved changes asks first](docs/screenshots/form-discard.png)

<img src="docs/screenshots/form-new-invalid.png" alt="New contact with an empty required name and a bad number marked red" width="640"> <img src="docs/screenshots/form-phone-dark.png" alt="Phone, dark mode: one column, statusbar as a dropdown" width="180">

_Screenshots from the Meteor demo app with seeded data._

Modelled on Odoo 20's form view: the record is always editable (fields look like text
until hovered), the save (cloud) and discard (×) icons appear next to the breadcrumb once
something changes, and the pager moves through the records of the list page you came from
("3 / 80"). **There is no auto-save:** leaving a record with unsaved changes (breadcrumb,
pager, New, or the browser's back button) asks "Discard changes?" first. Hotkeys: Alt+S save,
Alt+J discard, Alt+C new, Alt+N / Alt+P next / previous.

**1. Mark fields editable on the model.** Fields are read-only unless opted in:

```ts
{ name: 'name', type: 'char', searchable: true, editable: true, required: true },
{ name: 'stage', type: 'selection', editable: true, default: 'new', selection: [/* ... */] },
{ name: 'notes', type: 'text', editable: true },
{ name: 'createdAt', type: 'datetime' }, // shown read-only
```

Options: `editable`, `required`, `default` (value or function) and `maxLength` (default
1,000 for `char`, 100,000 for `text`).

**2. Turn on writing on the server.** Add `write` and / or `create` to the list source:

```ts
defineListSource({
  model: PartnerModel,
  collection: Partners,
  scope: (userId) => (userId ? { ownerId: userId } : null),
  write: {
    allowed: (userId, doc) => doc.ownerId === userId,       // optional
    validate: (values, doc, userId) => { /* throw Meteor.Error to refuse */ },
  },
  create: {
    allowed: (userId) => !!userId,                            // optional
    defaults: (userId) => ({ ownerId: userId, createdAt: new Date() }), // server-only fields
  },
});
```

This registers methods `ui-next.<model>.write` (`{ id, values }`, changed fields only) and
`ui-next.<model>.create` (`{ values }`, returns the new id). The server:

- only touches records inside `scope`, then runs `allowed`;
- rejects any key that isn't an `editable` field of the model, so secret fields
  (not on the model) and read-only ones (`createdAt`, `ownerId`) can't be set;
- type-checks every value (selection values must be in the list, integers whole, numbers
  finite, text within `maxLength`, dates real dates) and checks `required` fields;
- refuses a new record that would fall outside `scope`, so set scope fields in `defaults`
  (they win over client values). Don't make scope fields `editable`.

A `validate` error whose `details` is `JSON.stringify({ fields: ['email'] })` marks those
fields red. Reading uses the existing publication, so only declared fields reach the browser.

**3. Lay out the form (client)**, like an Odoo form arch:

```tsx
import { Field, FormView, Group, Header, HeaderButton, Notebook, Page, Sheet, StatusBar, Title } from 'ui-next-meteor/client';

<FormView
  model={PartnerModel}
  collection={Partners}
  recordId={id}                         // null for a new record
  onBack={() => navigate('/contacts')}
  pager={{ ids: pageIds, onChange: (next) => navigate(`/contacts/${next}`) }}
  onNew={() => navigate('/contacts/new')}
  onCreated={(newId) => navigate(`/contacts/${newId}`, { replace: true })}
  onDirtyChange={(dirty) => { dirtyRef.current = dirty; }}
>
  <Header>
    <HeaderButton action="setCompany" primary invisible={(r) => !!r.isCompany} />
    <StatusBar field="stage" clickable />
  </Header>
  <Sheet>
    <Title field="name" placeholder="e.g. Brandon Freeman" />
    <Group>
      <Group><Field name="company" /><Field name="country" /></Group>
      <Group><Field name="email" widget="email" /><Field name="phone" widget="phone" /></Group>
    </Group>
    <Notebook>
      <Page title="Sales"><Group><Group title="Sales"><Field name="credit" /></Group></Group></Page>
      <Page title="Notes"><Field name="notes" /></Page>
    </Notebook>
  </Sheet>
</FormView>
```

- `<Group>` of `<Group>`s makes columns (one column on phones); a `<Group>` of fields shows
  label / value rows; `title` adds a separator heading.
- `<Field>` picks an input from the type: text, textarea, formatted numbers, checkbox, date /
  datetime, dropdown (or `widget="radio"`); `email`, `phone` and `url` widgets add a link.
  `invisible`, `readonly` and `required` take a boolean or a function of the current values.
- `<StatusBar>` shows a selection field as Odoo's chevrons (a dropdown on phones); with
  `clickable` a click changes the value like any edit (save to keep it). `visible` limits
  the stages shown.
- `<HeaderButton action="...">` runs a model action on the saved record. It is disabled
  while there are unsaved changes, so it never runs on stale data. The ⚙ menu next to the
  breadcrumb lists the model's menu actions (Duplicate, Delete...); after Delete the form
  calls `onDeleted` (default `onBack`).
- `useFormRecord(model, collection, id)` is the state hook underneath, for custom layouts.

**Routing.** `FormView` doesn't depend on a router: it calls your callbacks. With
react-router, block the browser's back button while there are unsaved changes and reuse
the same dialog. The form reports `onDirtyChange(false)` synchronously before its own
confirmed navigations, so they aren't blocked twice:

```tsx
const dirty = useRef(false);
const blocker = useBlocker(({ currentLocation, nextLocation }) =>
  dirty.current && currentLocation.pathname !== nextLocation.pathname);
// ...
{blocker.state === 'blocked' && (
  <DiscardChangesDialog onConfirm={() => blocker.proceed()} onCancel={() => blocker.reset()} />
)}
```

Closing or reloading the tab with unsaved changes triggers the browser's own warning
(`guardUnload`, on by default). The demo (`examples/demo/imports/ui/Routes.tsx`) uses
`/contacts`, `/contacts/new` and `/contacts/:id`, and keeps the list mounted under the
form so going back keeps its search, page and scroll. Note for Meteor: react-router 7's
ES module build reads `import.meta`, which Meteor's bundler doesn't support, so the demo
imports its CommonJS build (`imports/ui/router.ts`).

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
library's own dev copy of React and break hooks ("Invalid hook call"). A plain
`npm install` won't refresh that copy, so after changing the library run
`meteor npm run sync:lib` in the demo (it rebuilds the library, deletes the old copy and
installs the new one).

### Running Meteor in Claude Code cloud sessions

Claude's built-in cloud environment blocks Meteor's download hosts. Select the personal
**ui-next-meteor** environment in the project's settings (Cloud environment). It allows
`install.meteor.com`, `static.meteor.com`, `static-meteor.netdna-ssl.com`,
`packages.meteor.com` and `warehouse.meteor.com`, so `curl https://install.meteor.com/ | sh`
works there.
