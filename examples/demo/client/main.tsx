import React from 'react';
import { createRoot } from 'react-dom/client';
import { Meteor } from 'meteor/meteor';
import { RouterProvider } from '/imports/ui/router';
import { router } from '/imports/ui/Routes';
import 'ui-next-meteor/styles.css';
import './main.css';

// Theme: 'auto' follows the OS; the demo's toggle stores the choice.
document.documentElement.setAttribute('data-uin-theme', localStorage.getItem('uin-theme') ?? 'auto');

Meteor.startup(() => {
  createRoot(document.getElementById('react-target')!).render(<RouterProvider router={router} />);
});
