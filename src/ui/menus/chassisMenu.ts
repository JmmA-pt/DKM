import type { SideMenuConfig } from '../sideMenu';

export const CHASSIS_MENU: SideMenuConfig = {
  categories: [
    {
      id: 'body',
      icon: 'car',
      label: { pt: 'Carroçaria', en: 'Body' },
      groups: [
        {
          items: [
            'chassis-select-body-type',
            'chassis-select-frame-type',
            'chassis-select-body-mat',
            'chassis-range-length',
            'chassis-range-width',
            'chassis-range-wheelbase',
            'chassis-range-track-width',
            'chassis-info-body',
          ],
        },
      ],
    },
    {
      id: 'weight',
      icon: 'weight',
      label: { pt: 'Pesos', en: 'Weight' },
      groups: [
        {
          items: [
            'chassis-select-eng-pos',
            'chassis-range-weight-balance',
            'chassis-range-ballast',
            'chassis-info-curb',
          ],
        },
      ],
    },
    {
      id: 'drivetrain',
      icon: 'drivetrain',
      label: { pt: 'Transmissão', en: 'Drivetrain' },
      groups: [
        {
          label: { pt: 'Tração', en: 'Drive' },
          items: ['chassis-select-dt-type', 'chassis-select-dt-mat', 'chassis-info-dt'],
        },
        {
          label: { pt: 'Diferencial', en: 'Differential' },
          items: ['chassis-select-diff-type', 'chassis-select-diff-mat', 'chassis-info-diff'],
        },
      ],
    },
    {
      id: 'brakes',
      icon: 'brake',
      label: { pt: 'Travões', en: 'Brakes' },
      groups: [
        {
          items: [
            'chassis-select-brk-type',
            'chassis-select-brk-mat',
            'chassis-select-brk-front-pistons',
            'chassis-select-brk-rear-pistons',
            'chassis-range-brake-front',
            'chassis-range-brake-rear',
            'chassis-info-brk',
          ],
        },
      ],
    },
    {
      id: 'suspension',
      icon: 'suspension',
      label: { pt: 'Suspensão', en: 'Suspension' },
      groups: [
        {
          items: [
            'chassis-select-susp-front',
            'chassis-select-susp-rear',
            'chassis-select-susp-mat',
            'chassis-range-ride-height',
            'chassis-info-susp',
          ],
        },
      ],
    },
    {
      id: 'results',
      icon: 'chart',
      label: { pt: 'Resultados', en: 'Results' },
      groups: [{ items: ['chassis-results-data', 'widget-chassis-tel', 'chassis-dock-telemetry'] }],
      wide: true,
    },
    {
      id: 'tuner',
      icon: 'tuner',
      label: { pt: 'Fine Tuner', en: 'Fine Tuner' },
      groups: [{ items: ['ft-bottom-mount-chassis'] }],
      wide: true,
    },
  ],
  footer: [
    { id: 'chassis-btn-back-motor', icon: 'block', label: { pt: 'Voltar ao motor', en: 'Back to engine' } },
    { id: 'chassis-btn-garage', icon: 'saved', label: { pt: 'Motores guardados', en: 'Saved engines' } },
    { id: 'chassis-btn-settings', icon: 'settings', label: { pt: 'Definições', en: 'Settings' } },
  ],
  tools: [
    { id: 'chassis-btn-3d-cutaway', icon: 'cut', label: { pt: 'Vista de corte', en: 'Cutaway view' } },
    { id: 'chassis-btn-3d-exploded', icon: 'explode', label: { pt: 'Vista explosiva', en: 'Exploded view' } },
    { id: 'chassis-btn-3d-autorotate', icon: 'rotate', label: { pt: 'Rodar', en: 'Auto-rotate' } },
    { id: 'chassis-btn-3d-reset', icon: 'reset', label: { pt: 'Repor vista', en: 'Reset view' } },
    { id: 'clear-view-app-chassis', icon: 'eye', label: { pt: 'Vista limpa', en: 'Clear view' } },
  ],
  back: { id: 'chassis-btn-back-launcher', icon: 'back', label: { pt: 'Início', en: 'Home' } },
};
