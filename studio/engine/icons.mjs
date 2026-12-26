// Minimal monochrome 1.5px-stroke SVG icons inspired by Apple SF Symbols.
const PATHS = {
  brand: '<path d="M12 3 3.5 7.5 12 12l8.5-4.5L12 3Z"/><path d="M3.5 12 12 16.5l8.5-4.5"/><path d="M3.5 16.5 12 21l8.5-4.5"/>',
  hand: '<path d="M18 11V6a1.5 1.5 0 0 0-3 0v3m0-3V4.5a1.5 1.5 0 0 0-3 0V9m0-4.5V4a1.5 1.5 0 0 0-3 0v7.5L7.3 9.8a1.5 1.5 0 0 0-2.1 2.1L9.5 18a4 4 0 0 0 2.8 1.2H14a4 4 0 0 0 4-4v-4.2Z"/>',
  pin: '<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z"/><circle cx="12" cy="11" r="2.2"/>',
  line: '<path d="M4 18 10 10l4 4 6-8"/><circle cx="4" cy="18" r="1.5"/><circle cx="20" cy="6" r="1.5"/>',
  box: '<rect x="4" y="4" width="16" height="16" rx="2.5" stroke-dasharray="3.2 2.4"/>',
  camera: '<path d="M4 8.5A2 2 0 0 1 6 6.5h2l1.2-2h5.6l1.2 2h2a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8.5Z"/><circle cx="12" cy="12.5" r="3"/>',
  pen: '<path d="M12 20h8"/><path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4L16.5 4.5Z"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M9 7h8v8"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H12"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M7 7l1 12.5a1.5 1.5 0 0 0 1.5 1.4h5a1.5 1.5 0 0 0 1.5-1.4L17 7"/>',
  eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.2A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-2.8 3.6"/><path d="M6.4 8.2A16.6 16.6 0 0 0 2.5 12S6 18 12 18c1.5 0 2.8-.3 4-.8"/>',
  sidebarLeft: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 4.5v15"/>',
  sidebarRight: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M15 4.5v15"/>',
  panelBottom: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 14.5h18"/>',
  maximize: '<path d="M15 4h5v5"/><path d="M9 20H4v-5"/><path d="M20 4l-6 6"/><path d="M4 20l6-6"/>',
  minimize: '<path d="M20 9h-5V4"/><path d="M4 15h5v5"/><path d="M15 9l5-5"/><path d="M9 15l-5 5"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M8.5 4v10M15.5 4v10M3 14h18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5Z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7"/><path d="M4 4v4.7h4.7"/>',
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z"/><path d="M9 4v13.5M15 6.5V20"/>',
  cube: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="8.8" cy="9.5" r="1.5"/><path d="M20.5 15.5 15.8 11 7 19.5"/>',
  audio: '<path d="M4 14v-4h3.5l4.5-4v12l-4.5-4H4Z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6"/><path d="M18.3 6.8a7.4 7.4 0 0 1 0 10.4"/>',
  nodes: '<circle cx="5.5" cy="7" r="2.2"/><circle cx="18.5" cy="7" r="2.2"/><circle cx="12" cy="17.5" r="2.2"/><path d="M7.7 7h8.6M6.8 8.9l4 6.6M17.2 8.9l-4 6.6"/>',
  folder: '<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5H10l2 2h6.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevronDown: '<path d="m7 10 5 5 5-5"/>',
  focus: '<path d="M4 9V6a2 2 0 0 1 2-2h3M20 9V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3M20 15v3a2 2 0 0 1-2 2h-3"/><circle cx="12" cy="12" r="2.2"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  layers: '<path d="M12 4 3.5 8.5 12 13l8.5-4.5L12 4Z"/><path d="M3.5 13 12 17.5l8.5-4.5"/>',
  play: '<path d="M7.5 5.5v13l10.5-6.5L7.5 5.5Z"/>',
  pause: '<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>',
  top: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M12 16V8m0 0-3 3m3-3 3 3"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.8 12h16.4M12 3.5c2.3 2.4 3.6 5.4 3.6 8.5s-1.3 6.1-3.6 8.5c-2.3-2.4-3.6-5.4-3.6-8.5s1.3-6.1 3.6-8.5Z"/>',
  slice: '<path d="M3 12h18" stroke-dasharray="2.5 2"/><path d="M5 7h14M5 17h14"/>',
  flask: '<path d="M9 3h6M10 3v5.5L4.8 18a2 2 0 0 0 1.75 3h10.9a2 2 0 0 0 1.75-3L14 8.5V3"/><path d="M7.5 14.5h9"/>',
  split: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M12 4.5v15"/>',
  save: '<path d="M5 4h11l3 3v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4Z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  sparkles: '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z"/><path d="M19 15l.7 2L21.5 18l-1.8.7-.7 2-.7-2-1.8-.7 1.8-1 .7-2Z"/>',
}

export function icon(name, size = 14) {
  const span = document.createElement('span')
  span.className = 'ico'
  span.setAttribute('aria-hidden', 'true')
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] ?? PATHS.cube}</svg>`
  return span
}
