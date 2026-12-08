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
- `confirm` opens a modal first (`{count}` is filled in).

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

The single method `ui-next.<model>.action` receives `{ name, target }`, where the target is `{ ids }` or `{ domain }` ("Select all"). Before `run` is called:

1. the target is ANDed with `scope`;
2. the optional `allowed(userId)` check runs;
3. the count is capped at `maxRecords` (default 1,000).

So `ids` only ever holds records the user can read. Write permissions beyond that belong in `run`.

A handler can return `message` (shown as a toast), `download` (saved by the browser) and `reload: false` to keep the selection.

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

Screens can add browser-only actions with `extraActions={[{ name, label, run(target, count) }]}`. In grouped lists, rows ticked inside open groups work the same way ("Select all" is off).

On phones, button actions move into the ⚙ menu and the menu opens as a bottom sheet. See [[Theming and Phones]].
