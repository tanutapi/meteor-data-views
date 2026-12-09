# Form View

![Contact form: breadcrumb, save and discard icons, record pager, statusbar, two-column groups and notebook tabs](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/form-dirty.png?raw=true)

![Leaving a record with unsaved changes asks first](https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/form-discard.png?raw=true)

<img src="https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/form-new-invalid.png?raw=true" alt="New contact with an empty required name and a bad number marked red" width="640"> <img src="https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/form-phone-dark.png?raw=true" alt="Phone, dark mode: one column, statusbar as a dropdown" width="180">

Modelled on Odoo 20's form view:

- The record is always editable. Fields look like text until hovered.
- The save (cloud) and discard (×) icons appear next to the breadcrumb once something changes.
- The pager moves through the records of the list page you came from ("3 / 80").
- **There is no auto-save.** Leaving a record with unsaved changes (breadcrumb, pager, New, or the browser's back button) asks "Discard changes?" first.
- Hotkeys: Alt+S save, Alt+J discard, Alt+C new, Alt+N / Alt+P next / previous.

## 1. Mark fields editable on the model

Fields are read-only unless opted in:

```ts
{ name: 'name', type: 'char', searchable: true, editable: true, required: true },
{ name: 'stage', type: 'selection', editable: true, default: 'new', selection: [/* ... */] },
{ name: 'notes', type: 'text', editable: true },
{ name: 'createdAt', type: 'datetime' }, // shown read-only
```

Options: `editable`, `required`, `default` (value or function) and `maxLength`. See [[Models and Fields]].

## 2. Turn on writing on the server

Add `write` and / or `create` to the list source:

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

This registers methods `mdv.<model>.write` (`{ id, values }`, changed fields only) and `mdv.<model>.create` (`{ values }`, returns the new id). The server:

- only touches records inside `scope`, then runs `allowed`;
- rejects any key that isn't an `editable` field of the model, so secret fields (not on the model) and read-only ones (`createdAt`, `ownerId`) can't be set;
- type-checks every value (selection values must be in the list, integers whole, numbers finite, text within `maxLength`, dates real dates) and checks `required` fields;
- refuses a new record that would fall outside `scope`, so set scope fields in `defaults` (they win over client values);
- refuses a change that would move a record outside `scope`, e.g. an editable `companyId` set to a company the user isn't in. The record is checked before it is saved (with Minimongo's matcher) and again in the database after saving; if that second check fails (a scope Minimongo can't run, such as `$where`, or two saves at once), the change is undone. Still, prefer not to make scope fields `editable`.

### Saving through your own code

When saving must go through existing business logic, such as an audit trail or a method that also updates other collections, give `write.handler` (and `create.handler`). The server still runs every check above, then calls your handler instead of `$set` / insert:

```ts
write: {
  // values: the changed, checked fields, keyed by field name (dotted paths stay dotted).
  handler: async (values, doc, userId) => {
    await saveUserProfile(userId, doc._id, values); // throw Meteor.Error to refuse
  },
},
create: {
  // values: checked fields merged with `defaults`. Return the new id.
  handler: async (values, userId) => createUserFromForm(userId, values),
},
```

Before your handler runs, the server tests the values against `scope` like the default save does (fields of virtual fields aren't tested, since they aren't stored at their name). For `create.handler` that means scope fields such as `ownerId` must come from `defaults` or the form, not be added by the handler. After the handler, the record is checked again in the database; if it no longer matches `scope` the method throws, but it does not undo what your handler saved.

A `validate` error whose `details` is `JSON.stringify({ fields: ['email'] })` marks those fields red. Reading uses the existing publication, so only declared fields reach the browser.

## 3. Lay out the form

Like an Odoo form arch:

```tsx
import { Field, FormView, Group, Header, HeaderButton, Notebook, Page, Ribbon, ButtonBox, StatButton, Sheet, StatusBar, Title } from '@tanutapi/meteor-data-views/client';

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
    <Ribbon title="Archived" invisible={(r) => r.active !== false} />
    <ButtonBox>
      <StatButton icon={<i className="fa fa-file" />} value={invoiceCount} label="Invoices" href={`/invoices?partner=${id}`} />
    </ButtonBox>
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

| Part | What it does |
| --- | --- |
| `<Group>` | A group of groups makes columns (one column on phones). A group of fields shows label / value rows. `title` adds a separator heading. |
| `<Field>` | Picks an input from the type: text, textarea, formatted numbers, checkbox, date / datetime, dropdown (or `widget="radio"`). `email`, `phone` and `url` widgets add a link. `invisible`, `readonly` and `required` take a boolean or a function of the current values. |
| `<StatusBar>` | Shows a selection field as Odoo's chevrons (a dropdown on phones). With `clickable`, a click changes the value like any edit (save to keep it). `visible` limits the stages shown. |
| `<HeaderButton action="...">` | Runs a model [[action|Actions]] on the saved record. Disabled while there are unsaved changes, so it never runs on stale data. |
| `<Notebook>` / `<Page>` | Tabs. |
| `<Title>` | The big name field at the top of the sheet. |
| `<ButtonBox>` / `<StatButton>` | Odoo's smart buttons in the sheet's top-right: icon, value (e.g. a count your app loads) and label. With `href` it is a real link (Ctrl/Cmd-click opens a tab), otherwise `onClick(values)`. The `<Sheet>` puts the box on top and a `<Ribbon>` in the corner of the content below it. Put `<ButtonBox>` directly inside `<Sheet>`: one wrapped in your own component isn't moved to the top. |
| `<Ribbon>` | Odoo's `web_ribbon`: a diagonal band across the sheet's top-right corner, e.g. a red "Archived". `tone` is `danger` (default), `success`, `warning`, `info` or `muted`; `invisible` decides when it shows. With a `<ButtonBox>`, it sits below the box. |

The ⚙ menu next to the breadcrumb lists the model's menu actions (Duplicate, Delete...), except those whose `invisible(values)` is true for this record. Actions with `params` open their dialog first. After Delete the form calls `onDeleted` (default `onBack`).

Anything else in the arch is plain React: a `<div>` or `<a>` inside `<Sheet>` or `<Group>` renders as is, and only `<Field>`s take part in validation, unsaved changes and saving.

The form view fills its container's height: the control panel stays in place and only the sheet scrolls. Give the container a height (e.g. `height: calc(100vh - 56px)` under a navbar); without one, the form is as tall as its content.

`useFormRecord(model, collection, id)` is the state hook underneath, for custom layouts.

### Smart buttons with counts

The package doesn't load the numbers: fetch them yourself, e.g. with a method, and show a dash while loading:

```tsx
function useCounts(id) {
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    let live = true;
    setCounts(null);
    if (id) Meteor.callAsync('users.trainingStats', { idUser: id }).then((c) => live && setCounts(c), () => live && setCounts({}));
    return () => { live = false; };
  }, [id]);
  return counts;
}

const counts = useCounts(id);
<Sheet>
  <Ribbon title="Archived" invisible={(v) => v.enabled !== false} />
  <ButtonBox>
    <StatButton icon={<i className="fa fa-certificate" />} label="Qualifications"
      value={counts?.qualifications ?? '–'} href={`/profile/${username}`} />
  </ButtonBox>
  {/* groups and fields */}
</Sheet>
```

## URLs and the back button

`FormView` doesn't depend on a router: it calls your callbacks. See [[Routing]] for wiring it to react-router.
