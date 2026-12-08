# Routing

`FormView` doesn't depend on a router: it calls `onBack`, `onNew`, `onCreated` and `pager.onChange`, and you navigate. The demo (`examples/demo/imports/ui/Routes.tsx`) uses react-router with these routes:

| URL | Screen |
| --- | --- |
| `/contacts` | List |
| `/contacts/new` | Form for a new record |
| `/contacts/:id` | Form for one record |

The list stays mounted under the form, so going back keeps its search, page and scroll.

## Guarding the back button

With react-router, block the browser's back button while there are unsaved changes and reuse the form's dialog. The form reports `onDirtyChange(false)` synchronously before its own confirmed navigations, so they aren't blocked twice:

```tsx
import { DiscardChangesDialog } from '@tanutapi/meteor-data-views/client';

const dirty = useRef(false);
const blocker = useBlocker(({ currentLocation, nextLocation }) =>
  dirty.current && currentLocation.pathname !== nextLocation.pathname);

// <FormView ... onDirtyChange={(d) => { dirty.current = d; }} />

{blocker.state === 'blocked' && (
  <DiscardChangesDialog onConfirm={() => blocker.proceed()} onCancel={() => blocker.reset()} />
)}
```

Closing or reloading the tab with unsaved changes triggers the browser's own warning (`guardUnload`, on by default).

## react-router and Meteor

react-router 7's ES module build reads `import.meta`, which Meteor's bundler doesn't support. The demo imports its CommonJS build instead (`imports/ui/router.ts`). Stay on react-router 7: version 8 has no `main` field, so this workaround doesn't apply to it.
