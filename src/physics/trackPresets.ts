import type { AppLang, EngineMode, EvConfig, IceConfig } from '../types/powertrain';
import { computeEvDyno } from './evPhysics';
import { computeIceDyno } from './icePhysics';

export interface TrackPresetEngine {
  key: `preset:${EngineMode}`;
  mode: EngineMode;
  name: Record<AppLang, string>;
  config: IceConfig | EvConfig;
}

export const DEFAULT_ICE_SAMPLE: IceConfig = {
  bore: 86,
  stroke: 86,
  compression_ratio: 10.6,
  max_rpm: 8200,
  combustivel: 'Gasolina 98',
  ciclo: '4T',
  cilindros: 6,
  admissao: 'Turbo',
  turbo_config: 'Paralelo',
  boost_control: 'blow_off',
  fuel_system: 'Injeção',
  intake_type: 'ITBs',
  intake_material: 'Fibra de Carbono',
  radiator_type: 'Triple-Pass Racing',
  flywheel: 'Aligeirado Cromoly',
  damper: 'Elastómero OEM',
  damper_weight: 2.8,
  gearbox_type: 'DCT',
  gearbox_speeds: 6,
  clutch_type: 'Carbono Multi-Disco',
  final_drive: 3.73,
  exhaust_type: 'Race Titanium',
  exhaust_tips: 'Dupla',
  exhaust_junction: 'X-Pipe',
  exhaust_diameter: 76,
  formato: 'I',
  v_angle: '60',
  material: 'Alumínio',
  piston_material: 'Forged',
  camshaft: 'DOHC',
  valve_type: 'Molas',
  num_valvulas: 4,
  turbo_bar: 1.5,
  sc_bar: 0,
  hybrid_type: 'PHEV P2+P4',
  emotor_arch: 'PMSM Radial',
  emotor_kw: 140,
  emotor_winding: 'Hairpin Cobre',
  emotor_cooling: 'Glicol (Camisa)',
  inverter_type: 'SiC Dual 800V',
  hv_voltage: 400,
  battery_arch: 'Sub-Piso',
  battery_chem: 'NMC 811',
  cell_format: 'Prismática',
  battery_kwh: 18,
  hybrid_mode: 'Equilibrado',
  hybrid_enabled: false,
};

export const DEFAULT_HYBRID_SAMPLE: IceConfig = {
  ...DEFAULT_ICE_SAMPLE,
  bore: 88,
  stroke: 82,
  compression_ratio: 10.2,
  max_rpm: 9000,
  cilindros: 6,
  formato: 'V',
  v_angle: '90',
  admissao: 'Biturbo',
  turbo_config: 'Paralelo',
  turbo_bar: 1.7,
  sc_bar: 0,
  piston_material: 'Titânio',
  valve_type: 'Pneumático',
  gearbox_type: 'Sequencial',
  gearbox_speeds: 7,
  final_drive: 3.91,
  hybrid_type: 'Hypercar MGU-K+H',
  emotor_arch: 'Axial Flux',
  emotor_kw: 220,
  emotor_winding: 'Hairpin Cobre',
  emotor_cooling: 'Imersão Dielétrica',
  inverter_type: 'GaN Alta Freq.',
  hv_voltage: 800,
  battery_arch: 'Estrutural 800V',
  battery_chem: 'Supercondensador',
  cell_format: 'Cilíndrica 4680',
  battery_kwh: 7.5,
  hybrid_mode: 'E-Boost Máximo',
  hybrid_enabled: true,
};

export const DEFAULT_EV_SAMPLE: EvConfig = {
  topology: 'Dual',
  motor_type: 'PMSM',
  stator_diam: 250,
  stack_len: 165,
  poles: 8,
  winding: 'Hairpin Cobre',
  housing_mat: 'Alumínio Fundido',
  rotor_type: 'Neodímio N52 (V-Shape)',
  cooling: 'Óleo Direto',
  bearing_type: 'Cerâmica Si3N4',
  field_weakening: 'Agressivo',
  regen_mode: 'One-Pedal Alta (180 kW)',
  rotor_mass: 14.5,
  voltage: 800,
  inverter: 'SiC Dual',
  current_limit: 750,
  battery_chem: 'NCA Performance',
  battery_kwh: 90,
  cell_format: 'Cilíndrica 4680',
  pack_arch: 'Skateboard (Piso)',
  drive_mode: 'Sport',
  max_rpm: 18000,
  gearbox_type: 'Caixa EV 2V',
  gearbox_speeds: '2',
  diff_type: 'e-LSD Vetorizado',
  final_drive: 9.73,
};

export const TRACK_PRESET_ENGINES: readonly TrackPresetEngine[] = [
  {
    key: 'preset:ice',
    mode: 'ice',
    name: {
      pt: 'I6 3.0L Turbo Track',
      en: '3.0L I6 Turbo Track',
    },
    config: DEFAULT_ICE_SAMPLE,
  },
  {
    key: 'preset:hybrid',
    mode: 'hybrid',
    name: {
      pt: 'V6 Biturbo Hypercar MGU-K',
      en: 'V6 Biturbo Hypercar MGU-K',
    },
    config: DEFAULT_HYBRID_SAMPLE,
  },
  {
    key: 'preset:electric',
    mode: 'electric',
    name: {
      pt: 'Dual PMSM 800V Track',
      en: 'Dual PMSM 800V Track',
    },
    config: DEFAULT_EV_SAMPLE,
  },
];

const presetSummaryCache = new Map<string, { peakPowerKw: number; peakTorqueNm: number }>();

/**
 * Computes and caches peak power and torque for a built-in Track Sim preset engine.
 */
export function getTrackPresetDynoSummary(preset: TrackPresetEngine): {
  peakPowerKw: number;
  peakTorqueNm: number;
} {
  const cached = presetSummaryCache.get(preset.key);
  if (cached) return cached;

  const summary =
    preset.mode === 'electric'
      ? computeEvDyno(preset.config as EvConfig)
      : computeIceDyno(preset.config as IceConfig, preset.mode === 'hybrid');

  const out = {
    peakPowerKw: summary.peakPowerKw,
    peakTorqueNm: summary.peakTorqueNm,
  };
  presetSummaryCache.set(preset.key, out);
  return out;
}

/**
 * Resolves a Track Sim preset key (e.g. `preset:ice`) to its preset entry.
 */
export function getTrackPresetByKey(key: string): TrackPresetEngine | null {
  if (!key.startsWith('preset:')) return null;
  return TRACK_PRESET_ENGINES.find((p) => p.key === key) || null;
}
