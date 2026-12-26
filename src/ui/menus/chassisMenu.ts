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
      id: 'wheels',
      icon: 'wheel',
      label: { pt: 'Jantes e Pneus', en: 'Wheels & Tyres' },
      groups: [
        {
          label: { pt: 'Jantes', en: 'Wheels' },
          items: [
            'chassis-select-wheel-design',
            'chassis-select-wheel-material',
            'chassis-select-wheel-finish',
            'chassis-range-wheel-front',
            'chassis-range-wheel-rear',
            'chassis-info-wheel',
          ],
        },
        {
          label: { pt: 'Pneus', en: 'Tyres' },
          items: [
            'chassis-select-tire-compound',
            'chassis-range-tire-front-width',
            'chassis-range-tire-front-aspect',
            'chassis-range-tire-rear-width',
            'chassis-range-tire-rear-aspect',
            'chassis-info-tire',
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
      groups: [{ items: ['widget-chassis-tel'] }],
      bottomItems: ['chassis-results-data'],
      wide: true,
    },
    {
      id: 'tuner',
      icon: 'tuner',
      label: { pt: 'Fine Tuner', en: 'Fine Tuner' },
      groups: [{ items: ['ft-side-mount-chassis'] }],
      bottomItems: ['ft-bottom-mount-chassis'],
      wide: true,
    },
  ],
  footer: [
    { id: 'chassis-btn-back-motor', icon: 'block', label: { pt: 'Voltar ao motor', en: 'Back to engine' } },
  ],
  tools: [],
  back: { id: 'chassis-btn-back-launcher', icon: 'back', label: { pt: 'Início', en: 'Home' } },
};
