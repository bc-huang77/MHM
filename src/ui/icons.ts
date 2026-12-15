// A tiny, device-independent icon set. All line icons use the same 24-unit grid.
const shapes = {
  hunt: '<path d="M3 4q6 0 14 11l-4-1 2 4Q6 8 3 4ZM21 4q-5 0-9 6m-3 3-4 5 4-2M4 20l3-3m13 3-4-4m-2 3 5-5M5 14l5 5" />',
  crest: '<path d="M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5ZM8 8l4 3 4-3m-4 3v6"/>',
  claw: '<path d="m6 21 3-10 6-8-3 10-6 8Zm-4-5 2-9 5-5-3 8-4 6Zm11 6 4-10 5-6-3 9-6 7Z" fill="currentColor" stroke-width="1"/>',
  play: '<path d="M7 4.3 20 12 7 19.7z" fill="currentColor"/>',
  flag: '<path d="M5 21V4m0 1c4-5 8 4 15-1v11c-6 5-10-4-15 0"/>',
  map: '<path d="M2 6 8.5 3l7 3L22 3v15l-6.5 3-7-3L2 21ZM8.5 3v15m7-12v15"/>',
  book: '<path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5 8l4 .7m-4 3 4 .7m6-3.7 4-.7m-4 4.7 4-.7"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M15.8 8a6 6 0 0 1 0 8m2.8-11a10 10 0 0 1 0 14"/>',
  muted: '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="m16 9 6 6m0-6-6 6"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  shrink: '<path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/>',
  time: '<circle cx="12" cy="14" r="8"/><path d="M12 10v4l2 2M10 2h4m-2 0v4m7 1 1-1"/>',
  retry: '<path d="M3 10a9 9 0 1 1 2 8m-2-8V4m0 6h6"/>',
  pause: '<path d="M8.5 6v12m7-12v12" stroke-width="4" />',
  home: '<path d="M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  next: '<path d="m8 4 8 8-8 8"/>',
  ok: '<path d="m4 12 5 5L20 6" stroke-width="3"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  star: '<path d="M12 2l3 6.7L22 10l-5 5 1.2 7L12 18.5 5.8 22 7 15l-5-5 7-1.3Z"/>',
  demo: '<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  bug: '<path d="M12 9c3 0 3 10 0 13-3-3-3-13 0-13Zm0 0c5-10 14-9 8-2-2 3-8 2-8 2Zm0 0C7-1-2 0 4 7c2 3 8 2 8 2Z"/>',
}
export type Icon = keyof typeof shapes
export function icon(name: Icon) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`
}
