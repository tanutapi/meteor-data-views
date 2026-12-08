import React from 'react';
import type { ActionIcon } from '../shared/actions';

const svg = (d: string) => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" className="uin-icon">
    <path fill="currentColor" d={d} />
  </svg>
);

/** Small inline icons, so the library needs no icon font. */
export const ACTION_ICONS: Record<ActionIcon | 'settings' | 'close' | 'arrow', React.ReactElement> = {
  trash: svg('M6 1h4l1 1h3v2H2V2h3l1-1Zm-3 4h10l-.8 9.2A2 2 0 0 1 10.2 16H5.8a2 2 0 0 1-2-1.8L3 5Zm3 2v6h1.5V7H6Zm2.5 0v6H10V7H8.5Z'),
  download: svg('M7 1h2v7.6l2.3-2.3 1.4 1.4L8 12.4 3.3 7.7l1.4-1.4L7 8.6V1ZM2 13h12v2H2v-2Z'),
  copy: svg('M5 1h8a2 2 0 0 1 2 2v8h-2V3H5V1ZM1 5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V5Zm2 0v8h7V5H3Z'),
  check: svg('M13.3 3.3 6 10.6 2.7 7.3 1.3 8.7 6 13.4l8.7-8.7-1.4-1.4Z'),
  archive: svg('M1 2h14v4H1V2Zm1 5h12v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7Zm4 2v1.5h4V9H6Z'),
  edit: svg('M11.3 1.3a1 1 0 0 1 1.4 0l2 2a1 1 0 0 1 0 1.4L6 13.4 2 14l.6-4 8.7-8.7ZM1 15h14v1H1v-1Z'),
  user: svg('M8 1a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Zm-6 14c0-3.3 2.7-5 6-5s6 1.7 6 5H2Z'),
  building: svg('M2 1h8v4h4v10H2V1Zm2 2v2h2V3H4Zm0 4v2h2V7H4Zm0 4v2h2v-2H4Zm4-4v2h2V7H8Zm0 4v2h2v-2H8Zm4-4v2h1V7h-1Zm0 4v2h1v-2h-1Z'),
  settings: svg('M7 0h2l.4 2.1a6 6 0 0 1 1.5.6l1.8-1.2 1.4 1.4-1.2 1.8c.3.5.5 1 .6 1.5L16 7v2l-2.1.4a6 6 0 0 1-.6 1.5l1.2 1.8-1.4 1.4-1.8-1.2a6 6 0 0 1-1.5.6L9 16H7l-.4-2.1a6 6 0 0 1-1.5-.6l-1.8 1.2-1.4-1.4 1.2-1.8a6 6 0 0 1-.6-1.5L0 9V7l2.1-.4c.1-.5.3-1 .6-1.5L1.5 3.3l1.4-1.4 1.8 1.2c.5-.3 1-.5 1.5-.6L7 0Zm1 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'),
  close: svg('M3.7 2.3 8 6.6l4.3-4.3 1.4 1.4L9.4 8l4.3 4.3-1.4 1.4L8 9.4l-4.3 4.3-1.4-1.4L6.6 8 2.3 3.7l1.4-1.4Z'),
  arrow: svg('M9 3 14 8l-5 5-1.4-1.4L10.2 9H2V7h8.2L7.6 4.4 9 3Z'),
};
