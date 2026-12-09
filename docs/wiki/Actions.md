# Actions

![Three rows selected: a "3 selected" pill, a "Set as company" button and the open Actions menu](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/actions-menu.png?raw=true)

![After "Select all": the pill reads "All 5,000 selected"](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/actions-select-all.png?raw=true)

Like Odoo 20: once rows are ticked, the control panel shows a filled **"N selected"** pill (with **→ Select all N** when the whole page is ticked and the search has more, and ✕ to unselect), the model's button actions, and a **⚙ Actions** dropdown. After "Select all" it reads **"All N selected"** and the action runs on the search domain instead of ids.

## Declare actions on the model

Actions live on the model, so every screen showing the model gets them, including the [[Form View]].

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

- `display: 'button'` shows it next to the pill; otherwise it goes in the ⚙ menu, where `group` adds dividers.
- Icons: `trash`, `download`, `copy`, `check`, `archive`, `edit`, `user`, `building`.
- `confirm` opens a modal first (`{count}` is filled in; `{count:record:records}` adds the singular or plural word).
- `params` asks for input first (a wizard, see below).
- `invisible(values)` hides the action in the form's ⚙ menu and on `<HeaderButton>` for records where it doesn't apply, e.g. Archive on an archived record. Lists always show it; the handler still decides.

## Actions with input (wizards)

Like Odoo's wizards, an action can ask for values before it runs. Declare `params` as scalar fields (`char`, `text`, numbers, `boolean`, `date`, `datetime`, `selection`):

```ts
{
  name: 'change_password', label: 'Change password', icon: 'edit',
  params: [
    { name: 'password', type: 'char', label: 'New password', required: true, minLength: 8, maxLength: 64, widget: 'password' },
    { name: 'confirm', type: 'char', label: 'Confirm password', required: true, sameAs: 'password', widget: 'password' },
  ],
},
```

Params can also be `many2one` (needs `relation`; the server checks the id against the relation's scope) or `tags` (optional `relation` for suggestions), e.g. `{ name: 'groups', type: 'tags', relation: 'groups', required: true }` for "Add to groups".

A `tags` param holds **strings (the labels), not ids**, and its relation only suggests them: the user can type a name that doesn't exist. Check the names in the handler and throw a `Meteor.Error` with a clear reason (shown in the dialog) before changing anything:

```ts
add_groups: {
  maxRecords: 20000,
  async run({ ids, params }) {
    const names = params.groups.map((g) => g.toUpperCase());
    const known = await Groups.find({ name: { $in: names } }).mapAsync((g) => g.name);
    const unknown = names.filter((n) => !known.includes(n));
    if (unknown.length) throw new Meteor.Error('unknown-group', `Unknown group: ${unknown.join(', ')}`);
    /* ... */
  },
},
```

The dialog shows `confirm` (if any) above one input per param. `widget: 'password'` hides what is typed. `minLength`, `maxLength`, `required` and `sameAs` (must equal another param) are checked in the dialog, then again on the server by the same code, and the handler gets the clean values as `ctx.params`. Unknown keys are refused. If the server refuses (e.g. a password policy in your handler), the error shows in the dialog and what was typed stays. The package never logs or stores param values, but they travel as Meteor method arguments: if your app uses an APM or method logger (e.g. Monti APM), filter the action method's `params` there so passwords aren't recorded.

The package never logs, stores or publishes param values; don't log them in your handler either.

## Server handlers

The server supplies one handler per declared action. Startup fails if one is missing or undeclared.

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

The single method `mdv.<model>.action` receives `{ name, target }`, where the target is `{ ids }` or `{ domain }` ("Select all"). Before `run` is called:

1. the target is ANDed with `scope`;
2. the optional `allowed(userId)` check runs;
3. the count is capped at `maxRecords` (default 1,000).

So `ids` only ever holds records the user can read. Write permissions beyond that belong in `run`.

Over `maxRecords` (with ids, or after "Select all" on a big search) the action doesn't run at all and the user sees "At most N records per action". Raise `maxRecords` for actions meant to run on a whole search.

The handler also gets `params`: the checked values of the action's `params` (`{}` without them).

A handler can return `message` (shown as a toast), `download` (saved by the browser; for a binary file such as .xlsx send `{ filename, content: base64, mimeType, base64: true }`) and `reload: false` to keep the selection.

## Client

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

Screens can add browser-only actions with `extraActions={[{ name, label, run(target, count, params) }]}`. With `noSelection: true` a browser action doesn't act on records (e.g. "Batch register" or "Import"): it shows in a ⚙ menu while nothing is selected, like Odoo's cog next to the list title, and its `run` gets `{ ids: [] }`. It can still have `params` and `confirm`. In grouped lists, rows ticked inside open groups work the same way ("Select all" is off).

On phones, button actions move into the ⚙ menu and the menu opens as a bottom sheet. See [[Theming and Phones]].

## Downloading files (CSV, Excel)

Return `download` from a handler. Text files go as they are; for a binary file such as .xlsx, send the bytes base64-encoded and set `base64: true`:

```ts
// server
import * as XLSX from 'xlsx';

exportXlsx: {
  maxRecords: 20000,
  allowed: (userId) => isAdmin(userId),
  async run({ ids }) {
    const rows = await Partners.find({ _id: { $in: ids } }, { fields: { name: 1, email: 1 } }).fetchAsync();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(({ name, email }) => ({ name, email }))), 'Contacts');
    return {
      message: `Exported ${rows.length.toLocaleString()} contacts.`,
      download: {
        filename: 'contacts.xlsx',
        content: XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        base64: true,
      },
      reload: false,
    };
  },
},
```

The whole file travels in the method result, so keep `maxRecords` at a size the server and browser handle comfortably (tens of thousands of rows is fine for a few columns).

## Actions without a selection

Some actions don't act on chosen records, like Odoo's "Import records" or "Export All" in the cog next to the list title. Give `SelectionActions` browser actions with `noSelection: true`: while no row is ticked, a ⚙ menu shows just those; once rows are ticked it switches to the normal actions (without them).

```tsx
const extraActions = [
  {
    name: 'export_all', label: 'Export all', icon: 'download', noSelection: true,
    // Every record matching the current search, through the server action above.
    run: async () => {
      const result = await runServerAction(PartnerModel, 'exportXlsx', { domain: search.domain });
      const d = result.download;
      if (d) downloadFile(d.filename, d.content, d.mimeType, d.base64);
      return { message: result.message, reload: false };
    },
  },
  {
    name: 'batch_register', label: 'Batch register', icon: 'user', noSelection: true,
    run: () => { openMyDialog(); return { reload: false }; },
  },
];

<SelectionActions model={PartnerModel} selection={selection} total={list.total} domain={search.domain} extraActions={extraActions} />
```

`run` gets `{ ids: [] }` and a count of 0. `params` and `confirm` work as for other actions. A server action called with `{ domain }` goes through the same checks as "Select all": `scope`, `allowed` and `maxRecords` (over it, the user sees "At most N records per action").
