export type AppLang = 'pt' | 'en';

export type PowertrainMode = 'launcher' | 'ice' | 'hybrid' | 'electric' | 'track';

export type EngineMode = 'ice' | 'hybrid' | 'electric';

export type UnitMode = 'metric' | 'imperial';

export type IceViewMode =
  | 'engine'
  | 'gearbox'
  | 'exhaust'
  | 'electric'
  | 'emotor'
  | 'battery'
  | 'all';

export type EvViewMode = 'engine' | 'gearbox' | 'battery' | 'all';

export interface IceConfig {
  bore: number;
  stroke: number;
  compression_ratio: number;
  max_rpm: number;
  combustivel: string;
  ciclo: string;
  cilindros: number;
  admissao: string;
  turbo_config: string;
  fuel_system?: string;
  intake_type: string;
  intake_material: string;
  radiator_type: string;
  flywheel: string;
  damper: string;
  damper_weight: number;
  gearbox_type: string;
  gearbox_speeds: number;
  gear_ratios?: number[];
  clutch_type: string;
  clutch_count?: number;
  final_drive: number;
  exhaust_type: string;
  exhaust_tips: string;
  exhaust_junction: string;
  exhaust_diameter: number;
  formato: string;
  v_angle: string;
  material: string;
  piston_material: string;
  camshaft: string;
  valve_type: string;
  num_valvulas: number;
  turbo_bar: number;
  sc_bar: number;
  hybrid_type: string;
  emotor_arch: string;
  emotor_kw: number;
  emotor_winding: string;
  emotor_cooling: string;
  inverter_type: string;
  hv_voltage: number;
  battery_arch: string;
  battery_chem: string;
  cell_format: string;
  battery_kwh: number;
  hybrid_mode: string;
  hybrid_enabled: boolean;
}

export interface EvConfig {
  topology: string;
  motor_type: string;
  stator_diam: number;
  stack_len: number;
  poles: number;
  winding: string;
  housing_mat: string;
  rotor_type: string;
  cooling: string;
  bearing_type: string;
  field_weakening: string;
  regen_mode: string;
  rotor_mass: number;
  voltage: number;
  inverter: string;
  current_limit: number;
  battery_chem: string;
  battery_kwh: number;
  cell_format: string;
  pack_arch: string;
  drive_mode: string;
  max_rpm: number;
  gearbox_type: string;
  gearbox_speeds: string;
  gear_ratios?: number[];
  diff_type: string;
  final_drive: number;
}

export interface DynoPoint {
  rpm: number;
  torqueNm: number;
  powerKw: number;
  iceTorqueNm?: number;
  icePowerKw?: number;
}

export interface DamperWeightStats {
  idealKg: number;
  damperW: number;
  wRatio: number;
  wIn: number;
  wHp: number;
  wTq: number;
  wTol: number;
  status: 'ok' | 'warn' | 'alert';
}

export interface RotorMassStats {
  idealKg: number;
  rotorMass: number;
  mRatio: number;
  mInertia: number;
  tipStressPenalty: number;
  status: 'ok' | 'warn' | 'alert';
}

export interface IceEngineSim {
  on: boolean;
  throttlePct: number;
  spaceHeld: boolean;
  preSpaceThrottlePct: number;
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  inertiaFactor: number;
  rotInertia: number;
  slowMo: number;
  currentGear: number;
  maxGears: number;
  shiftFlashUntil: number;
  unitMode: UnitMode;
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  icePeakPowerKw: number;
  icePeakTorqueNm: number;
  evPeakPowerKw: number;
  damperIdealKg?: number;
  hoverRpm: number | null;
}

export interface EvEngineSim {
  on: boolean;
  throttlePct: number;
  spaceHeld: boolean;
  preSpaceThrottlePct: number;
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  inertiaFactor: number;
  rotInertia: number;
  slowMo: number;
  currentGear: number;
  maxGears: number;
  shiftFlashUntil: number;
  unitMode: UnitMode;
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  baseRpm: number;
  effPct: number;
  regenKw: number;
  rotorIdealKg: number;
  isRegening: boolean;
  hoverRpm: number | null;
}

export interface EngineSnapshot {
  mode: EngineMode;
  config: IceConfig | EvConfig;
  peak_power_kw: number;
  peak_torque_nm: number;
  max_rpm: number;
  summary: string;
}

export interface SavedEngine {
  id: number;
  name: string;
  mode: EngineMode;
  notes: string;
  summary: string;
  peak_power_kw: number;
  peak_torque_nm: number;
  max_rpm: number;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type VehicleArchetypeId =
  | 'city'
  | 'compact_hatch'
  | 'track'
  | 'gt'
  | 'supercar'
  | 'hypercar'
  | 'offroad'
  | 'truck_light'
  | 'truck_heavy';

export type FineTunerGoal = 'balanced' | 'performance' | 'economy' | 'towing';

export interface EngineDimensionsMm {
  lengthMm: number;
  widthMm: number;
  depthMm: number;
  volumeLiters: number;
}

export interface FineTunerMetrics {
  vehicleWeightTonnes: number;
  totalWeightKg: number;
  engineCoreWeightKg: number;
  powertrainWeightKg: number;
  dimensions: EngineDimensionsMm;
  bayFits: boolean;
  bayFitLabel: string;
  powerToWeightKwPerT: number;
  powerToWeightHpPerT: number;
  torqueToWeightNmPerT: number;
  lPer100Km: number;
  mpgUs: number;
  mpgUk: number;
  kwhPer100Km: number | null;
  tankOrBatteryLabel: string;
  rangeKm: number;
  rangeMi: number;
  zeroTo100Sec: number;
  topSpeedKmh: number;
  maxGradePct: number;
}

export interface FineTunerTip {
  severity: 'good' | 'tip' | 'warn';
  text: string;
}

export interface FineTunerAdvisorResult {
  score: number;
  detectedIntentLabel: string;
  headline: string;
  tips: FineTunerTip[];
  recommendedSummary: string;
  recommendedIcePatch?: Partial<IceConfig>;
  recommendedEvPatch?: Partial<EvConfig>;
  suggestedWeightTonnes: number;
}

export interface ActiveModeController {
  deactivate(): void;
  setLang(lang: AppLang): void;
  refreshStudioBg(): void;
  refreshPerfMode(): void;
  getSnapshot(): EngineSnapshot;
  loadConfig(cfg: Record<string, unknown>): void;
}
