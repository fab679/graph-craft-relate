import type { ReactNode } from "react";

/**
 * Hand-drawn 24px stroke icons for the dock and panels (indigo workbench UI).
 * Path data ported from the reference; chevronRight + monitor kept for the
 * projects shell. `currentColor`, rendered by `Icon`.
 */
export const DOCK_ICON_PATHS = {
  pointer: <path d="M6.5 4.5l11 6.8-5.2 1.3-2.4 5z" />,
  select: <path d="M4 9V5h4 M16 5h4v4 M20 15v4h-4 M8 19H4v-4 M10.5 10.5l5 1.8-2.1 1.1-1.1 2.1z" />,
  connect: <path d="M8.2 17a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0z M20.2 7a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0z M7.6 15.4l8.8-6.8 M13.6 8.2l2.8.4-.4 2.8" />,
  add: <path d="M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z M12 8.5v7 M8.5 12h7" />,
  undo: <path d="M9 7L5 11l4 4 M5 11h8a5 5 0 0 1 0 10h-2" />,
  redo: <path d="M15 7l4 4-4 4 M19 11h-8a5 5 0 0 0 0 10h2" />,
  find: <path d="M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M16.2 16.2L21 21" />,
  /** explore: a seed node branching into a neighbourhood (distinct from search) */
  explore: (
    <>
      <circle cx="12" cy="12" r="2.1" />
      <circle cx="5" cy="5.5" r="1.6" />
      <circle cx="19" cy="6.5" r="1.6" />
      <circle cx="6.5" cy="19" r="1.6" />
      <circle cx="18.5" cy="18" r="1.6" />
      <path d="M10.3 10.4 6.3 6.7 M13.8 11.1l3.7-3.3 M10.8 13.7l-3.2 3.7 M13.7 13.1l3.3 3.3" />
    </>
  ),
  layers: <path d="M12 3l9 5-9 5-9-5z M3 12.5l9 5 9-5 M3 16.5l9 5 9-5" />,
  layout: <path d="M7 7.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M21 7.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M14 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M6.6 9.2l4.2 7.9 M17.4 9.2l-4.2 7.9 M7 7.5h10" />,
  focus: <path d="M13.5 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M17.5 12a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0z" />,
  analyze: <path d="M6 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M4 17c0-7 7-3 9-7s1-4 5-5" />,
  time: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 7v5l3.5 2" />,
  map: <path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z M9 4v14 M15 6v14" />,
  groups: <path d="M14.5 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z M20.5 14a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" />,
  db: <path d="M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />,
  file: <path d="M5 3h11l3 3v15H5z M8 3v5h7V3 M8 21v-7h8v7" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  sun: <path d="M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M12 3v2 M12 19v2 M3 12h2 M19 12h2 M5.6 5.6L7 7 M17 17l1.4 1.4 M18.4 5.6L17 7 M7 17l-1.4 1.4" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  note: <path d="M4 5h16v11H10l-4 4v-4H4z" />,
  send: <path d="M4 12l16-8-6 16-3-7z" />,
  trash: <path d="M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13" />,
  eraser: <path d="M4 16l8-8 5 5-8 8H5z M9 11l5 5 M4 20h16" />,
  pin: <path d="M12 17v5 M9 3h6l-1 6 3 3H7l3-3z" />,
  eye: <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />,
  eyeOff: <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M4 4l16 16" />,
  play: <path d="M7 5l12 7-12 7z" />,
  pause: <path d="M8 5v14 M16 5v14" />,
  close: <path d="M6 6l12 12 M18 6L6 18" />,
  plus: <path d="M12 5v14 M5 12h14" />,
  minus: <path d="M5 12h14" />,
  info: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 11v5 M12 7.5v.5" />,
  chevronRight: <path d="M9.5 6 15.5 12 9.5 18" />,
  fit: <path d="M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5" />,
  expand: <path d="M9 4H4v5 M15 4h5v5 M9 20H4v-5 M15 20h5v-5" />,
  swatch: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  sync: (<><path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 3v4.5h-4.5" /></>),
  palette: <path d="M12 3a9 9 0 0 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4 6 6 0 0 0-9-6z M7 9v.5 M9.5 6.5v.5 M14.5 6.5v.5 M17 9v.5" />,
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
      <path d="M14.5 6.5l3 3" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a1 1 0 0 1 1-1h9" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9 M17 7h3 M4 17h3 M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type DockIconKey = keyof typeof DOCK_ICON_PATHS;
