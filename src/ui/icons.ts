export type IconName =
  | 'block' | 'crank' | 'valve' | 'intake' | 'fuel' | 'exhaust' | 'gearbox' | 'electric' | 'chart' | 'tuner'
  | 'stator' | 'rotor' | 'inverter' | 'battery'
  | 'car' | 'weight' | 'drivetrain' | 'brake' | 'wheel' | 'suspension'
  | 'track' | 'lap'
  | 'garage' | 'saved' | 'settings' | 'back' | 'close'
  | 'cut' | 'explode' | 'rotate' | 'reset' | 'all' | 'eye'
  | 'power' | 'slow' | 'horn';

/** Contents of a 24×24 outline SVG, per icon. */
export const ICON_PATHS: Record<IconName, string> = {
  // engine block with three bores
  block: '<path d="M3 8h18v10H3z"/><path d="M5 8V5h3v3M10.5 8V5h3v3M16 8V5h3v3"/><path d="M7 13h10"/>',
  // crankshaft: main journals and two offset throws
  crank: '<path d="M2 12h3V6h5v6h4v6h5v-6h3"/><path d="M6 6h3M15 18h3"/>',
  // poppet valve
  valve: '<path d="M12 3v11"/><path d="M9 6h6"/><path d="M12 14c-1 3-4 3.5-7 4v3h14v-3c-3-.5-6-1-7-4z"/>',
  // turbo / compressor scroll
  intake: '<path d="M12 4a8 8 0 1 0 8 8V4h-8"/><circle cx="12" cy="12" r="3"/><path d="M12 9c2 0 3-1 3-2M15 12c0 2 1 3 2 3M12 15c-2 0-3 1-3 2M9 12c0-2-1-3-2-3"/>',
  // fuel drop
  fuel: '<path d="M12 3c3 4.500 6 7.500 6 11.500a6 6 0 0 1-12 0C6 10.500 9 7.500 12 3z"/><path d="M9.500 15a2.500 2.500 0 0 0 2.500 2.500"/>',
  // exhaust pipe, muffler and smoke
  exhaust: '<path d="M2 14h4M6 11h9v6H6z"/><path d="M15 13h4v3h-4"/><path d="M21 14c1-1 1-2 0-3M20 8c1-1 1-2 0-3"/>',
  // H-pattern gear lever gate
  gearbox: '<circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><path d="M5 7v10M12 7v10M19 7v5H5"/>',
  // lightning bolt
  electric: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  // axes and power curve
  chart: '<path d="M3 3v18h18"/><path d="M6 17c3-1 4-9 8-10s5 2 6 3"/>',
  // tuning sliders
  tuner: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  stator: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.600 5.600l2.900 2.900M15.500 15.500l2.900 2.900M18.400 5.600l-2.900 2.900M8.500 15.500l-2.900 2.900"/>',
  rotor: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v6M12 14v6M4 12h6M14 12h6"/>',
  inverter: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 9h5M6 12h5"/><path d="M13 16c1-3 2-3 2.500 0s1.500 3 2.500 0"/>',
  battery: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M7 7V5h2v2M15 7V5h2v2M6 13h4M14 13h4M16 11v4"/>',
  car: '<path d="M3 16v-4l2-1 2-4h9l3 4 2 1v4h-2M9 16h6M3 16h2"/><circle cx="7" cy="16.500" r="2"/><circle cx="17" cy="16.500" r="2"/>',
  weight: '<circle cx="12" cy="6" r="3"/><path d="M7 9h10l3 12H4z"/>',
  // two axles joined by a shaft, with a differential
  drivetrain: '<path d="M3 4h3v6H3zM18 4h3v6h-3zM3 14h3v6H3zM18 14h3v6h-3z"/><path d="M6 7h12M6 17h12M12 7v3M12 14v3"/><circle cx="12" cy="12" r="2"/>',
  // brake disc and caliper
  brake: '<circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="2.500"/><path d="M16 4.500a10 10 0 0 1 0 15l-2-3a6 6 0 0 0 0-9z"/>',
  // tyre, rim and five spokes
  wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.500"/><path d="M12 10.500V6M13.400 11.500l4.300-1.400M12.900 13.200l2.600 3.700M11.100 13.200l-2.600 3.700M10.600 11.500l-4.300-1.400"/>',
  // coil spring between two mounts
  suspension: '<path d="M8 3h8M8 21h8M12 3v2M12 19v2"/><path d="M7 7l10-2-10 6 10-2-10 6 10-2-10 6 10-1"/>',
  track: '<path d="M7 4h9a4 4 0 0 1 1 8c-2 .500-3 1-2 3s0 5-4 5H7a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z"/><path d="M11 2v4"/>',
  // stopwatch
  lap: '<circle cx="12" cy="14" r="7"/><path d="M12 14l3-3M10 3h4M12 3v4M18 7l1.500-1.500"/>',
  garage: '<path d="M3 21V9l9-6 9 6v12"/><path d="M7 21v-9h10v9M7 15h10M7 18h10"/>',
  saved: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.700 3.600 3 8 3s8-1.300 8-3V5M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900 7 7M17 17l2.100 2.100M19.100 4.900 17 7M7 17l-2.100 2.100"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  // solid with a section plane through it
  cut: '<path d="M10 5H4v14h6M14 5h6v14h-6"/><path d="M12 2v3M12 8v3M12 14v3M12 20v2"/>',
  explode: '<path d="M9 9h6v6H9z"/><path d="M7 7 3 3M3 7V3h4M17 7l4-4M17 3h4v4M7 17l-4 4M3 17v4h4M17 17l4 4M21 17v4h-4"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.500-5.800"/><path d="M19 2v5h-5"/>',
  // home framing of the camera
  reset: '<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="3"/>',
  all: '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/>',
  eye: '<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  power: '<path d="M12 3v9"/><path d="M7 6a8 8 0 1 0 10 0"/>',
  // snail, for slow motion
  slow: '<path d="M2 19h17a3 3 0 0 0 3-3V9"/><circle cx="10" cy="12" r="6"/><path d="M10 12a2 2 0 1 1 2 2M22 9l1-3M20 9l-1-3"/>',
  horn: '<path d="M3 10v4h4l9 5V5l-9 5z"/><path d="M19 9c1.500 1.500 1.500 4.500 0 6"/>',
};

/** Draws the icon as a CSS mask, so that code which rewrites the element's text does not remove it. */
export function setIcon(el: HTMLElement, name: IconName): void {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" ` +
    `stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
  el.dataset.icon = name;
  el.style.setProperty('--icon', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}
