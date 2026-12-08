import React from 'react';
import { createRoot } from 'react-dom/client';
import { Meteor } from 'meteor/meteor';
import { RouterProvider } from '/imports/ui/router';
import { restoreTheme, setTheme, type UinTheme } from 'ui-next-meteor/client';
import { router } from '/imports/ui/Routes';
import 'ui-next-meteor/styles.css';
import './main.css';

// Theme: 'auto' follows the OS unless a choice was saved. There is no theme button
// for now; switch it from the browser console with uinSetTheme('dark' | 'light' | 'auto').
restoreTheme('auto');
(window as any).uinSetTheme = (theme: UinTheme) => setTheme(theme, { remember: true });

Meteor.startup(() => {
  createRoot(document.getElementById('react-target')!).render(<RouterProvider router={router} />);
});
