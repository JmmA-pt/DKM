export type AppLang = 'pt' | 'en';

export type SimPhysicsMode = 'realistic' | 'free_dyno' | 'vacuum';
/** The engine garage has no road, so no realistic mode. */
export type EnginePhysicsMode = Exclude<SimPhysicsMode, 'realistic'>;

export interface SimPhysicsFlags {
  aeroDrag: boolean;
  aeroAppendages: boolean;
  wheelRolling: boolean;
  tireGripLimit: boolean;
  drivetrainLosses: boolean;
  rotationalInertia: boolean;
  engineBraking: boolean;
  dynoRollers: boolean;
  brakeFade: boolean;
}

export type PowertrainMode =
  | 'launcher'
  | 'ice'
  | 'hybrid'
  | 'electric'
  | 'track'
  | 'steam'
  | 'jet'
  | 'chassis';

export type DrivetrainType = 'RWD' | 'FWD' | 'AWD' | '4WD';
export type DrivetrainMaterial =
  | 'carbon_steel'
  | 'chromoly_4130'
  | 'forged_alu'
  | 'carbon_fiber';

export type BrakeType =
  | 'solid_disc'
  | 'vented_disc'
  | 'drilled_slotted'
  | 'slotted_track'
  | 'floating_6pot'
  | 'carbon_ceramic';
export type BrakeMaterial =
  | 'cast_iron'
  | 'high_carbon_iron'
  | 'ceramic_composite'
  | 'carbon_carbon';
export type BrakePistonCount = 1 | 2 | 4 | 6 | 8 | 10;

export type DifferentialType =
  | 'open'
  | 'lsd_torsen'
  | 'lsd_clutch'
  | 'e_diff'
  | 'spool_locked';
export type DifferentialMaterial =
  | 'nodular_iron'
  | 'forged_steel_4340'
  | 'billet_alu_6061'
  | 'titanium_6al4v';

export type ChassisBodyType =
  | 'unibody_coupe'
  | 'sedan_gt'
  | 'hatch_compact'
  | 'hypercar_monocoque'
  | 'open_wheel_buggy'
  | 'pickup_truck'
  | 'grand_limo';
export type ChassisFrameType =
  | 'perimeter_rails'
  | 'tubular_spaceframe'
  | 'monocoque_tub'
  | 'ladder_heavy'
  | 'twin_spar_backbone';
export type ChassisMaterial =
  | 'mild_steel'
  | 'high_strength_steel'
  | 'chromoly_4130'
  | 'alu_6061'
  | 'magnesium_alloy'
  | 'titanium_aluminum'
  | 'carbon_monocoque';

export type SuspensionType =
  | 'oem_comfort'
  | 'sport_progressive'
  | 'coilover_2way'
  | 'pushrod_track'
  | 'inboard_mag_pushrod'
  | 'air_adaptive';
export type SuspensionMaterial =
  | 'stamped_steel'
  | 'forged_alu'
  | 'light_titanium'
  | 'carbon_composite';

export type EnginePosition = 'front' | 'mid' | 'mid_rear' | 'rear';

export type WheelDesign =
  | 'multi_spoke'
  | 'five_spoke'
  | 'mesh'
  | 'steel_holes'
  | 'aero_cover'
  | 'beadlock'
  | 'fuchs'
  | 'montecarlo'
  | 'f40'
  | 'teledial'
  | 'bbs_rs'
  | 'minilite'
  | 'te37'
  | 'wire'
  | 'oz_ultraleggera'
  | 'oz_superturismo'
  | 'oz_rally';
export type WheelMaterial = 'steel' | 'cast_alu' | 'forged_alu' | 'magnesium' | 'carbon';
export type WheelFinish = 'silver' | 'anthracite' | 'bronze' | 'gold' | 'white';
export type TireCompound =
  | 'eco'
  | 'touring'
  | 'sport'
  | 'semi_slick'
  | 'slick'
  | 'wet'
  | 'all_terrain'
  | 'drag';

export interface WheelSetup {
  wheel_design: WheelDesign;
  wheel_material: WheelMaterial;
  wheel_finish: WheelFinish;
  wheel_front_in: number;
  wheel_rear_in: number;
  tire_compound: TireCompound;
  tire_front_width_mm: number;
  tire_rear_width_mm: number;
  tire_front_aspect: number;
  tire_rear_aspect: number;
}

export interface ChassisConfig extends Partial<WheelSetup> {
  chassis_type: ChassisBodyType;
  frame_type: ChassisFrameType;
  chassis_material: ChassisMaterial;
  drivetrain_type: DrivetrainType;
  drivetrain_material: DrivetrainMaterial;
  brake_type: BrakeType;
  brake_material: BrakeMaterial;
  brake_front_pistons: BrakePistonCount;
  brake_rear_pistons: BrakePistonCount;
  brake_front_size_mm: number;
  brake_rear_size_mm: number;
  diff_type: DifferentialType;
  diff_material: DifferentialMaterial;
  suspension_type: SuspensionType;
  suspension_front_type?: SuspensionType;
  suspension_rear_type?: SuspensionType;
  suspension_material: SuspensionMaterial;
  engine_position: EnginePosition;
  weight_balance_front_pct: number;
  ride_height_mm: number;
  wheelbase_mm: number;
  track_width_mm: number;
  vehicle_length_mm?: number;
  vehicle_width_mm?: number;
  curb_ballast_kg?: number;
}

export interface ChassisMetrics {
  chassisBodyMassKg: number;
  chassisTotalMassKg: number;
  totalWeightDeltaKg: number;
  unsprungWeightDeltaKg: number;
  drivetrainLossPct: number;
  drivetrainEfficiency: number;
  launchGripMult: number;
  lateralGripMult: number;
  /** Tyre share of lateralGripMult against the stock set. */
  tireGripMult: number;
  brakeDecelG: number;
  brakeDistance100To0M: number;
  thermalFadeResistancePct: number;
  rideHeightDeltaMm: number;
  chassisScore: number;
  componentMassKg: {
    bodyFrame: number;
    drivetrain: number;
    brakes: number;
    diff: number;
    suspension: number;
    wheels: number;
  };
}

export type EngineMode = 'ice' | 'hybrid' | 'electric';

export type UnitMode = 'metric' | 'imperial';

export type TachometerMode = 'digital' | 'analog' | 'mix';

export type IceViewMode =
  | 'engine'
  | 'gearbox'
  | 'exhaust'
  | 'electric'
  | 'emotor'
  | 'battery'
  | 'all';

export type EvViewMode = 'engine' | 'gearbox' | 'battery' | 'all';

export type BoostControlType =
  | 'blow_off'
  | 'no_bov'
  | 'e_turbo'
  | 'bypass_sc'
  | 'diverter'
  | 'wastegate';

/** Kind of V8: sets its sound, firing order and crankshaft. European when missing. */
export type V8Sound = 'Europeu' | 'Americano';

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
  boost_control?: BoostControlType;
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
  exhaust_muffler?: string;
  exhaust_tips: string;
  exhaust_junction: string;
  exhaust_diameter: number;
  formato: string;
  v_angle: string;
  v8_sound?: V8Sound;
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
  chassis_config?: ChassisConfig;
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
  chassis_config?: ChassisConfig;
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

export type SteamEngineTypeId =
  | 'watt_beam'
  | 'locomotive'
  | 'corliss'
  | 'compound_marine'
  | 'uniflow'
  | 'turbine';

export type SteamBoilerType = 'Fire-Tube' | 'Water-Tube' | 'Cornish' | 'Flash Steam';

export type SteamFuelType =
  | 'Carvão Antracite'
  | 'Lenha / Biomassa'
  | 'Fuelóleo Pesado'
  | 'Coque / Turfa';

export type SteamCondenserType = 'Atmosférico' | 'Jato de Água' | 'Superfície (Vácuo)';

export type SteamSuperheatLevel = 'Saturado' | 'Moderado (+60°C)' | 'Alto (+150°C)';

export type SteamActingType = 'Simples Efeito' | 'Duplo Efeito';

export type SteamValveGearType =
  | 'Corrediça D'
  | 'Stephenson'
  | 'Walschaerts'
  | 'Corliss Rotativa'
  | 'Poppet Uniflow'
  | 'Bocal Fixo';

export type SteamFlywheelType = 'Leve' | 'Padrão' | 'Volante Industrial' | 'Colossal Beam';

export type SteamGovernorType =
  | 'Manual'
  | 'Watt Centrífugo'
  | 'Porter Alta Vel.'
  | 'Hartnell Mola';

export interface SteamConfig {
  engine_type: SteamEngineTypeId;
  boiler_type: SteamBoilerType;
  fuel_type: SteamFuelType;
  boiler_pressure_bar: number;
  superheat: SteamSuperheatLevel;
  condenser: SteamCondenserType;
  cylinders: number;
  acting: SteamActingType;
  bore_mm: number;
  stroke_mm: number;
  valve_gear: SteamValveGearType;
  cutoff_pct: number;
  flywheel: SteamFlywheelType;
  governor: SteamGovernorType;
  max_rpm: number;
  reverser: 'forward' | 'reverse';
}

export interface SteamIndicatorPoint {
  vNorm: number;
  pBar: number;
}

export interface SteamDynoResult {
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  mepBar: number;
  indicatedPowerKw: number;
  thermalEffPct: number;
  steamFlowKgH: number;
  waterLPerH: number;
  fuelKgH: number;
  specificSteamKgKwh: number;
  pistonSpeedMs: number;
  displacementL: number;
  indicatorLoop: SteamIndicatorPoint[];
  warningKeys: string[];
}

export interface SteamEngineSim {
  on: boolean;
  throttlePct: number;
  spaceHeld: boolean;
  preSpaceThrottlePct: number;
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  liveBoilerBar: number;
  slowMo: number;
  unitMode: UnitMode;
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  hoverRpm: number | null;
}

export type JetEngineTypeId =
  | 'turbojet_centrifugal'
  | 'turbojet_axial'
  | 'turboprop'
  | 'ramjet'
  | 'turbofan_low'
  | 'turboramjet'
  | 'turbofan_high'
  | 'propfan'
  | 'turbofan_geared'
  | 'scramjet';

export type JetIntakeType = 'Subsonic Pitot' | 'Supersonic Cone' | 'Diverterless DSI' | 'Scramjet Wedge';
export type JetBladeMaterial = 'Liga de Titânio' | 'Inconel 718' | 'Compósito Carbono';
export type JetCombustorType = 'Canular' | 'Anular' | 'Can-Anular';
export type JetFuelType = 'Jet-A1 (Querosene)' | 'JP-8 Militar' | 'SAF Biocombustível' | 'Hidrogénio Líquido';
export type JetSpoolConfig = '1 Eixo' | '2 Eixos' | '3 Eixos';
export type JetAfterburnerMode = 'Desligado' | 'Pós-Combustor Padrão' | 'Pós-Combustor Máx.';
export type JetNozzleType = 'Convergente Fixo' | 'Convergente-Divergente' | 'Chevron Silenciador';
export type JetCycleMode = 'Turbojato' | 'Turbofan' | 'Turboprop' | 'Propfan' | 'Ramjet' | 'Scramjet';

export interface JetConfig {
  engine_type: JetEngineTypeId;
  cycle_mode: JetCycleMode;
  intake_type: JetIntakeType;
  bpr: number;
  compressor_stages: number;
  opr: number;
  fan_diam_mm: number;
  blade_material: JetBladeMaterial;
  combustor_type: JetCombustorType;
  fuel_type: JetFuelType;
  tit_c: number;
  turbine_stages: number;
  spools: JetSpoolConfig;
  fuel_flow_pct: number;
  afterburner: JetAfterburnerMode;
  nozzle_type: JetNozzleType;
  max_rpm: number;
  reverser: 'closed' | 'deployed';
}

export interface JetStationPoint {
  station: string;
  pBar: number;
  tC: number;
}

export interface JetDynoResult {
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  dryThrustKn: number;
  wetThrustKn: number;
  tsfcGkns: number;
  egtC: number;
  exhaustVelMs: number;
  exhaustMach: number;
  thrustToWeight: number;
  massFlowKgS: number;
  engineWeightKg: number;
  stations: JetStationPoint[];
  warningKeys: string[];
}

export interface JetEngineSim {
  on: boolean;
  throttlePct: number;
  spaceHeld: boolean;
  preSpaceThrottlePct: number;
  afterburnerActive: boolean;
  currentRpm: number;
  idleRpm: number;
  maxRpm: number;
  liveEgtC: number;
  liveThrustKn: number;
  slowMo: number;
  unitMode: UnitMode;
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  hoverRpm: number | null;
}
