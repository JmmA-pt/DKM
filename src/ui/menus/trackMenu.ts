import type { SideMenuConfig } from '../sideMenu';

export const TRACK_MENU: SideMenuConfig = {
  categories: [
    {
      id: 'setup',
      icon: 'track',
      label: { pt: 'Motor e circuito', en: 'Engine and circuit' },
      groups: [{ items: ['trk-select-engine', 'trk-select-circuit'] }],
    },
    {
      id: 'lap',
      icon: 'lap',
      label: { pt: 'Volta', en: 'Lap' },
      // Buttons before the map: both fit in the sheet on a phone.
      groups: [{ items: ['track-engine-mode-pill', 'trk-lap-controls', 'widget-track-sim'] }],
      wide: true,
    },
    {
      id: 'results',
      icon: 'chart',
      label: { pt: 'Resultados', en: 'Results' },
      groups: [{ items: ['trk-results-data'] }],
      bottomBar: true,
    },
  ],
  footer: [
    { id: 'chassis-garage-app-track', icon: 'garage', label: { pt: 'Garagem de chassis', en: 'Chassis garage' } },
  ],
  tools: [],
  back: { id: 'track-btn-back-launcher', icon: 'back', label: { pt: 'Início', en: 'Home' } },
};
