import type { SideMenuConfig } from '../sideMenu';

export const EV_MENU: SideMenuConfig = {
  categories: [
    {
      id: 'stator',
      icon: 'stator',
      label: { pt: 'Estator', en: 'Stator' },
      groups: [
        {
          items: [
            'ev-select-topology',
            'ev-select-motor-type',
            'ev-input-stator-diam',
            'ev-input-stack-len',
            'ev-select-poles',
            'ev-select-winding',
            'ev-select-housing-mat',
          ],
        },
      ],
    },
    {
      id: 'rotor',
      icon: 'rotor',
      label: { pt: 'Rotor', en: 'Rotor' },
      groups: [
        {
          items: [
            'ev-select-rotor-type',
            'ev-select-bearing-type',
            'ev-input-rotor-mass',
            'ev-select-cooling',
          ],
        },
      ],
    },
    {
      id: 'inverter',
      icon: 'inverter',
      label: { pt: 'Inversor e condução', en: 'Inverter and driving' },
      groups: [
        {
          items: [
            'ev-select-voltage',
            'ev-select-inverter',
            'ev-input-current-limit',
            'ev-select-drive-mode',
            'ev-select-field-weakening',
            'ev-select-regen-mode',
            'ev-input-rpm',
          ],
        },
      ],
    },
    {
      id: 'battery',
      icon: 'battery',
      label: { pt: 'Bateria', en: 'Battery' },
      groups: [
        {
          items: [
            'ev-select-battery-chem',
            'ev-input-battery-kwh',
            'ev-select-cell-format',
            'ev-select-pack-arch',
          ],
        },
      ],
    },
    {
      id: 'gearbox',
      icon: 'gearbox',
      label: { pt: 'Caixa', en: 'Gearbox' },
      groups: [
        {
          items: [
            'ev-select-gearbox-type',
            'ev-select-gearbox-speeds',
            'ev-select-diff-type',
            'ev-select-final-drive',
            'ev-gear-ratios-section',
          ],
        },
      ],
    },
    {
      id: 'results',
      icon: 'chart',
      label: { pt: 'Resultados', en: 'Results' },
      wide: true,
      groups: [{ items: ['ev-widget-dyno'] }],
      bottomItems: ['ev-results-data'],
    },
    {
      id: 'tuner',
      icon: 'tuner',
      label: { pt: 'Fine Tuner', en: 'Fine Tuner' },
      wide: true,
      groups: [{ items: ['ft-side-mount-ev'] }],
      bottomItems: ['ft-bottom-mount-ev'],
    },
  ],
  footer: [
    {
      id: 'chassis-garage-app-ev',
      icon: 'car',
      label: { pt: 'Garagem de chassis', en: 'Chassis garage' },
    },
  ],
  tools: [],
  back: { id: 'ev-btn-back-launcher', icon: 'back', label: { pt: 'Início', en: 'Home' } },
};
