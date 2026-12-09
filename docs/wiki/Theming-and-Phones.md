# Theming and Phones

<img src="https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/dark-grouped.png?raw=true" alt="Grouped contacts list in dark mode" width="640"> <img src="https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/phone-actions-dark.png?raw=true" alt="Phone, dark mode: selection pill, gear button and the actions menu as a bottom sheet" width="180"> <img src="https://github.com/tanutapi/meteor-data-views/blob/main/docs/screenshots/phone-selected.png?raw=true" alt="Phone, light mode: 3 selected, pager, search and list" width="180">

## Dark mode

Dark mode is opt-in, so an app without dark styles isn't half-darkened:

```html
<html data-mdv-theme="dark">  <!-- always dark -->
<html data-mdv-theme="auto">  <!-- follow the operating system -->
<html data-mdv-theme="light"> <!-- default -->
```

The attribute also works on any container, to theme just part of a page.

## Switching from JavaScript

```ts
import { getTheme, restoreTheme, setTheme } from '@tanutapi/meteor-data-views/client';

restoreTheme('auto');                    // at startup: the saved choice, else 'auto'
setTheme('dark', { remember: true });    // switch and save it in localStorage
setTheme('light', { target: someDiv });  // theme just one container
getTheme();                              // 'light' | 'dark' | 'auto'
```

The demo has no theme button for now. Switch it from the browser console with `mdvSetTheme('dark')` (or `'light'`, `'auto'`); the choice is remembered.

## Brand colors

Every color is a `--mdv-*` CSS variable (`--mdv-bg`, `--mdv-text`, `--mdv-primary`, `--mdv-page-bg`, ...), so a brand theme is a few overrides:

```css
:root {
  --mdv-primary: #0d6efd;
}
```

## Phones

Under 768px (`SMALL_SCREEN_QUERY`):

- the control panel becomes two rows: the title or selection bar with the pager, then a full-width search;
- the title hides while rows are selected;
- button actions move into the ⚙ menu, which drops its label, and "Select all N" becomes "All";
- the Actions menu opens as a bottom sheet;
- the Filters / Group By panel stacks its columns;
- the list keeps scrolling sideways with pinned columns;
- forms use one column and the statusbar becomes a dropdown.

`useIsSmall()` is exported for apps that want the same breakpoint.
