import type { SideMenuConfig } from '../sideMenu';

export const ICE_MENU: SideMenuConfig = {
  categories: [
    {
      id: 'block',
      icon: 'block',
      label: { pt: 'Bloco', en: 'Block' },
      groups: [
        {
          items: [
            'select-formato',
            'select-cilindros',
            'select-v-angle',
            'select-v8-sound',
            'input-bore',
            'input-stroke',
            'select-material',
          ],
        },
      ],
    },
    {
      id: 'crank',
      icon: 'crank',
      label: { pt: 'Cambota e pistões', en: 'Crankshaft and pistons' },
      groups: [
        {
          items: [
            'select-piston-material',
            'input-rpm',
            'select-flywheel',
            'select-damper',
            'input-damper-weight',
          ],
        },
      ],
    },
    {
      id: 'valves',
      icon: 'valve',
      label: { pt: 'Válvulas', en: 'Valves' },
      groups: [{ items: ['select-camshaft', 'select-valve-type', 'select-valves'] }],
    },
    {
      id: 'intake',
      icon: 'intake',
      label: { pt: 'Admissão', en: 'Intake' },
      groups: [
        {
          items: [
            'select-admissao',
            'select-intake-type',
            'select-intake-material',
            'select-turbo-config',
            'input-turbo-boost',
            'input-sc-boost',
            'select-boost-control',
          ],
        },
      ],
    },
    {
      id: 'fuel',
      icon: 'fuel',
      label: { pt: 'Combustível', en: 'Fuel' },
      groups: [
        { items: ['select-fuel-system', 'input-cr', 'select-combustivel', 'select-radiator-type'] },
      ],
    },
    {
      id: 'exhaust',
      icon: 'exhaust',
      label: { pt: 'Escape', en: 'Exhaust' },
      groups: [
        {
          items: [
            'select-exhaust-type',
            'select-exhaust-muffler',
            'select-exhaust-tips',
            'select-exhaust-junction',
            'input-exhaust-diameter',
            'exhaust-sound-note',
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
            'select-gearbox-type',
            'select-gearbox-speeds',
            'select-clutch-type',
            'select-clutch-count',
            'input-final-drive',
            'gear-ratios-section',
          ],
        },
      ],
    },
    {
      id: 'electric',
      icon: 'electric',
      label: { pt: 'Parte elétrica', en: 'Electric system' },
      groups: [
        { items: ['electric-subview-bar'] },
        {
          label: { pt: 'Motor elétrico', en: 'Electric motor' },
          items: [
            'select-hybrid-type',
            'select-hybrid-mode',
            'select-emotor-arch',
            'input-emotor-kw',
            'select-emotor-winding',
            'select-emotor-cooling',
            'select-inverter-type',
          ],
        },
        {
          label: { pt: 'Bateria', en: 'Battery' },
          items: [
            'select-hv-voltage',
            'select-battery-arch',
            'select-battery-chem',
            'select-cell-format',
            'input-battery-kwh',
          ],
        },
      ],
    },
    {
      id: 'results',
      icon: 'chart',
      label: { pt: 'Resultados', en: 'Results' },
      groups: [{ items: ['widget-dyno'] }],
      bottomItems: ['ice-results-data'],
      wide: true,
    },
    {
      id: 'tuner',
      icon: 'tuner',
      label: { pt: 'Fine Tuner', en: 'Fine Tuner' },
      groups: [{ items: ['ft-side-mount-ice'] }],
      bottomItems: ['ft-bottom-mount-ice'],
      wide: true,
    },
  ],
  footer: [
    { id: 'chassis-garage-app-ice', icon: 'car', label: { pt: 'Garagem de chassis', en: 'Chassis garage' } },
  ],
  tools: [],
  back: { id: 'btn-back-launcher', icon: 'back', label: { pt: 'Início', en: 'Home' } },
};
