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
      groups: [{ items: ['track-engine-mode-pill', 'trk-lap-controls', 'widget-track-sim', 'track-dock-telemetry'] }],
      wide: true,
    },
    {
      id: 'results',
      icon: 'chart',
      label: { pt: 'Resultados', en: 'Results' },
      groups: [{ items: ['trk-results-data'] }],
    },
  ],
  footer: [
    { id: 'chassis-garage-app-track', icon: 'garage', label: { pt: 'Garagem de chassis', en: 'Chassis garage' } },
    { id: 'track-btn-settings', icon: 'settings', label: { pt: 'Definições', en: 'Settings' } },
  ],
  tools: [
    { id: 'track-btn-3d-cutaway', icon: 'cut', label: { pt: 'Vista de corte', en: 'Cutaway view' } },
    { id: 'track-btn-3d-autorotate', icon: 'rotate', label: { pt: 'Rodar', en: 'Auto-rotate' } },
    { id: 'track-btn-3d-reset', icon: 'reset', label: { pt: 'Repor vista', en: 'Reset view' } },
    { id: 'clear-view-app-track', icon: 'eye', label: { pt: 'Vista limpa', en: 'Clear view' } },
  ],
  back: { id: 'track-btn-back-launcher', icon: 'back', label: { pt: 'Início', en: 'Home' } },
};
