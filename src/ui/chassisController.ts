import { engineAudio } from '../audio/engineAudio';
import { Chassis3DViewer } from '../graphics/chassisViewer';
import { besidePanelInset } from '../graphics/viewInset';
import { LAUNCHER_I18N } from '../i18n/common';
import {
  BRAKE_MATERIAL_SPECS,
  BRAKE_PISTON_OPTIONS,
  BRAKE_TYPE_SPECS,
  CHASSIS_BODY_TYPE_SPECS,
  CHASSIS_FRAME_TYPE_SPECS,
  CHASSIS_MATERIAL_SPECS,
  computeChassisMetrics,
  computeChassisTrackDynamics,
  computeEffectiveInertialMassKg,
  computeVehicleDragForceN,
  DIFF_MATERIAL_SPECS,
  DIFF_TYPE_SPECS,
  DRIVETRAIN_MATERIAL_SPECS,
  DRIVETRAIN_TYPE_SPECS,
  ENGINE_POSITION_SPECS,
  getOptionLabel,
  resolveSimPhysicsFlags,
  SUSPENSION_MATERIAL_SPECS,
  SUSPENSION_TYPE_SPECS,
  type ChassisOptionSpec,
} from '../physics/chassisPhysics';
import { computeEvDyno } from '../physics/evPhysics';
import {
  computeEvPhysicalDimensionsAndWeight,
  computeIcePhysicalDimensionsAndWeight,
} from '../physics/fineTunerPhysics';
import {
  computeGearShiftRpm,
  formatGearLabel,
  getEvGearboxBehavior,
  getEvMaxGears,
  getIceGearboxBehavior,
  getIceMaxGears,
  getOutputDriveScale,
  resolveGearRatios,
} from '../physics/gearboxSim';
import { computeIceDyno } from '../physics/icePhysics';
import { evaluateIceStartupStep } from '../physics/engineStartup';
import { DEFAULT_EV_SAMPLE, DEFAULT_ICE_SAMPLE } from '../physics/trackPresets';
import { computeZeroTo100Sec } from '../physics/trackSim';
import { sampleDynoAtRpm } from '../physics/units';
import {
  computeWheelEffects,
  growWheelsForBrakes,
  isStockWheels,
  minRimIn,
  STOCK_WHEELS,
  TIRE_COMPOUND_SPECS,
  tireRadiusMm,
  WHEEL_DESIGN_SPECS,
  WHEEL_FINISH_SPECS,
  WHEEL_MATERIAL_SPECS,
  wheelSetupOf,
} from '../physics/wheelPhysics';
import { fitChassisToEngine } from '../physics/tubularChassis';
import { appState } from '../state/appState';
import type {
  AppLang,
  BrakeMaterial,
  BrakePistonCount,
  BrakeType,
  ChassisBodyType,
  ChassisConfig,
  ChassisFrameType,
  ChassisMaterial,
  DifferentialMaterial,
  DifferentialType,
  DrivetrainMaterial,
  DrivetrainType,
  DynoPoint,
  EngineMode,
  EnginePosition,
  EngineSnapshot,
  EvConfig,
  EvEngineSim,
  IceConfig,
  IceEngineSim,
  SimPhysicsMode,
  SuspensionMaterial,
  SuspensionType,
  TireCompound,
  WheelDesign,
  WheelFinish,
  WheelMaterial,
} from '../types/powertrain';
import { CHASSIS_MENU } from './menus/chassisMenu';
import { bindExplodedAndHoverControls, type ExplodedInspectHandle } from './partInspect';
import { updateRpmRedlineVisual } from './redlineVisual';
import { mountSideMenu } from './sideMenu';
import { createTachometerGauge } from './tachometerGauge';

export interface ChassisController {
  activate(lang: AppLang): void;
  deactivate(): void;
  setLang(lang: AppLang): void;
  setPage(pageIdx: number): void;
  getPage(): number;
  getViewer(): Chassis3DViewer | null;
  refreshStudioBg(): void;
  refreshPerfMode(): void;
}

const CHASSIS_I18N = {
  pt: {
    backMotor: '← Voltar ao Motor',
    backLauncher: '← Início',
    cutawayOn: 'Vista Corte',
    cutawayOff: 'Bloco Sólido',
    explodedOn: 'Vista Explosiva: ON',
    explodedOff: 'Vista Explosiva',
    explodedTitle: 'Separar componentes de tração, travões, diferencial e suspensão',
    autoRotate: 'Auto-Rodar',
    resetView: 'Repor Vista',
    brakeActive: '🔥 A Travar...',
    brakeIdle: '🛑 Testar Travão',
    brakeTitle: 'Clique para manter travado · Atalho Shift trava enquanto premir',
    engineOn: 'Motor Ligado',
    engineOff: 'Ligar Motor',
    saveComboBtn: '💾 Guardar Chassis + Motor',
    saveComboTitle: 'Guardar o chassis atual junto com o motor nos Motores Guardados',
    telRpmLbl: 'ROTAÇÃO',
    telGearLbl: 'MUDANÇA',
    gearTitle: 'Mudanças: prima Q (reduzir) ou E (subir)',
    gearDownTitle: 'Reduzir mudança (Q)',
    gearUpTitle: 'Subir mudança (E)',
    telSpeedLbl: 'ROLOS',
    telTorqueLbl: 'BINÁRIO DYNO',
    peakWord: 'Máx',
    telLaunchLbl: 'TRAÇÃO ARRANQUE',
    telAccelLbl: '0–100 KM/H',
    telLatLbl: 'CURVA LATERAL',
    panelTitle: 'DINÂMICA DO CHASSIS',
    barLaunch: 'Arranque / Tração',
    barBrake: 'Desaceleração Travagem',
    barCorner: 'Aderência Lateral',
    barFade: 'Resistência Térmica Travões',
    lblBodyType: 'TIPO DE CHASSIS',
    lblFrameType: 'ESTRUTURA / QUADRO',
    lblBodyMat: 'MATERIAL DO CHASSIS',
    lblLength: 'COMPRIMENTO (L)',
    lblWidth: 'LARGURA (W)',
    lblBallast: 'LASTRO / EQUIP. (CURB)',
    sumCombinedLbl: 'PESO COMBINADO (MOTOR + CHASSIS)',
    sumPwLbl: 'RELAÇÃO PESO / POTÊNCIA',
    sumFrameLbl: 'CHASSIS & ESTRUTURA',
    sumPowertrainLbl: 'MOTOR & TRAÇÃO',
    sumHandlingLbl: 'DIFERENCIAL & SUSPENSÃO',
    sumBrakesLbl: 'SISTEMA DE TRAVAGEM',
    lblWheelbase: 'ENTRE-EIXOS',
    lblTrackWidth: 'BITOLA (TRACK)',
    lblEngPos: 'POSIÇÃO DO MOTOR',
    lblWeightBal: 'EQUILÍBRIO DE PESO',
    lblDtType: 'TIPO DE TRAÇÃO',
    lblDtMat: 'MATERIAL DOS VEIOS',
    lblDiffType: 'TIPO DE DIFERENCIAL',
    lblDiffMat: 'MATERIAL DO DIFERENCIAL',
    lblBrkType: 'TIPO DE TRAVÕES',
    lblBrkMat: 'MATERIAL DISCOS & PINÇAS',
    lblBrkFrontPistons: 'PISTÕES DIANTEIROS',
    lblBrkRearPistons: 'PISTÕES TRASEIROS',
    lblBrakeFront: 'DISCO DIANTEIRO',
    lblBrakeRear: 'DISCO TRASEIRO',
    lblSuspFront: 'SUSPENSÃO DIANTEIRA',
    lblSuspRear: 'SUSPENSÃO TRASEIRA',
    lblSuspMat: 'MATERIAL BRAÇOS & MOLAS',
    lblRideHeight: 'ALTURA AO SOLO',
    effPrefix: 'Eficiência',
    lossPrefix: 'Perdas',
    fadeWord: 'Fade',
    latWord: 'Lateral',
    launchWord: 'Arranque',
    unsprungWord: 'Não susp.',
    frontShort: 'F',
    rearShort: 'T',
    lblWheelDesign: 'DESENHO DA JANTE',
    lblWheelMat: 'MATERIAL DA JANTE',
    lblWheelFinish: 'ACABAMENTO DA JANTE',
    lblWheelFront: 'JANTE DIANTEIRA',
    lblWheelRear: 'JANTE TRASEIRA',
    lblTireCompound: 'COMPOSTO DO PNEU',
    lblTireFrontWidth: 'LARGURA DIANTEIRA',
    lblTireFrontAspect: 'PERFIL DIANTEIRO',
    lblTireRearWidth: 'LARGURA TRASEIRA',
    lblTireRearAspect: 'PERFIL TRASEIRO',
    sumWheelsLbl: 'JANTES & PNEUS',
    wheelCornerWord: 'Cada roda com pneu',
    frontDiscWord: 'O disco dianteiro',
    rearDiscWord: 'O disco traseiro',
    minRimText: '{disc} de {mm} mm pede jante {rim} no mínimo.',
  },
  en: {
    backMotor: '← Back to Engine',
    backLauncher: '← Home',
    cutawayOn: 'Cutaway View',
    cutawayOff: 'Solid Block',
    explodedOn: 'Exploded View: ON',
    explodedOff: 'Exploded View',
    explodedTitle: 'Separate drivetrain, differential, brake, and suspension assemblies',
    autoRotate: 'Auto-Rotate',
    resetView: 'Reset View',
    brakeActive: '🔥 Braking...',
    brakeIdle: '🛑 Test Brake',
    brakeTitle: 'Click to keep brake locked on · Hold Shift to brake momentarily',
    engineOn: 'Engine Running',
    engineOff: 'Start Engine',
    saveComboBtn: '💾 Save Chassis + Engine',
    saveComboTitle: 'Save current chassis together with the active engine to Saved Engines',
    telRpmLbl: 'ENGINE RPM',
    telGearLbl: 'GEAR',
    gearTitle: 'Shifting: press Q (downshift) or E (upshift)',
    gearDownTitle: 'Downshift (Q)',
    gearUpTitle: 'Upshift (E)',
    telSpeedLbl: 'ROLLERS',
    telTorqueLbl: 'DYNO TORQUE',
    peakWord: 'Peak',
    telLaunchLbl: 'LAUNCH GRIP',
    telAccelLbl: '0–100 KM/H',
    telLatLbl: 'LATERAL GRIP',
    panelTitle: 'CHASSIS DYNAMICS',
    barLaunch: 'Launch / Traction',
    barBrake: 'Braking Decel',
    barCorner: 'Lateral Cornering',
    barFade: 'Brake Fade Resistance',
    lblBodyType: 'CHASSIS / BODY TYPE',
    lblFrameType: 'FRAME ARCHITECTURE',
    lblBodyMat: 'CHASSIS MATERIAL',
    lblLength: 'OVERALL LENGTH (L)',
    lblWidth: 'OVERALL WIDTH (W)',
    lblBallast: 'TRIM / CURB BALLAST',
    sumCombinedLbl: 'COMBINED WEIGHT (ENGINE + CHASSIS)',
    sumPwLbl: 'POWER-TO-WEIGHT RATIO',
    sumFrameLbl: 'CHASSIS & FRAME',
    sumPowertrainLbl: 'ENGINE & DRIVETRAIN',
    sumHandlingLbl: 'DIFF & SUSPENSION',
    sumBrakesLbl: 'BRAKING SYSTEM',
    lblWheelbase: 'WHEELBASE LENGTH',
    lblTrackWidth: 'TRACK WIDTH',
    lblEngPos: 'ENGINE POSITION',
    lblWeightBal: 'WEIGHT BALANCE',
    lblDtType: 'DRIVETRAIN TYPE',
    lblDtMat: 'AXLE / SHAFT MATERIAL',
    lblDiffType: 'DIFFERENTIAL TYPE',
    lblDiffMat: 'DIFFERENTIAL MATERIAL',
    lblBrkType: 'BRAKE SYSTEM TYPE',
    lblBrkMat: 'ROTOR & CALIPER MATERIAL',
    lblBrkFrontPistons: 'FRONT PISTONS',
    lblBrkRearPistons: 'REAR PISTONS',
    lblBrakeFront: 'FRONT DISC SIZE',
    lblBrakeRear: 'REAR DISC SIZE',
    lblSuspFront: 'FRONT SUSPENSION',
    lblSuspRear: 'REAR SUSPENSION',
    lblSuspMat: 'ARMS & SPRING MATERIAL',
    lblRideHeight: 'RIDE HEIGHT',
    effPrefix: 'Efficiency',
    lossPrefix: 'Loss',
    fadeWord: 'Fade',
    latWord: 'Lateral',
    launchWord: 'Launch',
    unsprungWord: 'Unsprung',
    frontShort: 'F',
    rearShort: 'R',
    lblWheelDesign: 'WHEEL DESIGN',
    lblWheelMat: 'WHEEL MATERIAL',
    lblWheelFinish: 'WHEEL FINISH',
    lblWheelFront: 'FRONT RIM',
    lblWheelRear: 'REAR RIM',
    lblTireCompound: 'TYRE COMPOUND',
    lblTireFrontWidth: 'FRONT WIDTH',
    lblTireFrontAspect: 'FRONT PROFILE',
    lblTireRearWidth: 'REAR WIDTH',
    lblTireRearAspect: 'REAR PROFILE',
    sumWheelsLbl: 'WHEELS & TYRES',
    wheelCornerWord: 'Each wheel with tyre',
    frontDiscWord: 'The front disc',
    rearDiscWord: 'The rear disc',
    minRimText: '{disc} ({mm} mm) needs at least a {rim}" rim.',
  },
} as const;

export function createChassisController(hooks: {
  onShowLauncher: () => void;
  onBackToEngine: () => void;
  getActiveEngineSnapshot?: () => EngineSnapshot | null;
  onUpdateEngineConfig?: (mode: EngineMode, patch: Partial<IceConfig> | Partial<EvConfig>) => void;
  onOpenSaveWithChassis?: () => void;
  onStateUpdated?: () => void;
  onPageChanged?: () => void;
}): ChassisController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const canvas = byId<HTMLCanvasElement>('chassis-3d-canvas');
  const btnBackMotorTop = byId<HTMLButtonElement>('chassis-btn-back-motor');
  const btnBackLauncher = byId<HTMLButtonElement>('chassis-btn-back-launcher');
  const selectPhysicsMode = byId<HTMLSelectElement>('settings-chassis-physics-mode');
  const btnCutaway = byId<HTMLButtonElement>('chassis-btn-3d-cutaway');
  const btnExploded = byId<HTMLButtonElement>('chassis-btn-3d-exploded');
  const btnAutoRotate = byId<HTMLButtonElement>('chassis-btn-3d-autorotate');
  const btnResetView = byId<HTMLButtonElement>('chassis-btn-3d-reset');
  const btnEnginePower = byId<HTMLButtonElement>('chassis-btn-engine-power');
  const btnEnginePowerLabel = byId<HTMLElement>('chassis-btn-engine-power-label');
  const btnBrake = byId<HTMLButtonElement>('chassis-btn-brake');
  const btnSaveCombo = byId<HTMLButtonElement>('chassis-btn-save-combo');

  const telRpmPill = byId<HTMLElement>('chassis-telemetry-rpm-pill');
  const lblTelRpm = byId<HTMLElement>('chassis-lbl-tel-rpm');
  const liveRpmVal = byId<HTMLElement>('chassis-live-rpm-value');
  const telGearPill = byId<HTMLElement>('chassis-telemetry-gear-pill');
  const btnGearDown = byId<HTMLButtonElement>('chassis-btn-gear-down');
  const liveGearVal = byId<HTMLElement>('chassis-live-gear-value');
  const btnGearUp = byId<HTMLButtonElement>('chassis-btn-gear-up');

  const selectBodyType = byId<HTMLSelectElement>('chassis-select-body-type');
  const selectFrameType = byId<HTMLSelectElement>('chassis-select-frame-type');
  const selectBodyMat = byId<HTMLSelectElement>('chassis-select-body-mat');
  const rangeLength = byId<HTMLInputElement>('chassis-range-length');
  const rangeWidth = byId<HTMLInputElement>('chassis-range-width');
  const rangeBallast = byId<HTMLInputElement>('chassis-range-ballast');
  const rangeWheelbase = byId<HTMLInputElement>('chassis-range-wheelbase');
  const rangeTrackWidth = byId<HTMLInputElement>('chassis-range-track-width');
  const selectEngPos = byId<HTMLSelectElement>('chassis-select-eng-pos');
  const rangeWeightBal = byId<HTMLInputElement>('chassis-range-weight-balance');
  const selectDtType = byId<HTMLSelectElement>('chassis-select-dt-type');
  const selectDtMat = byId<HTMLSelectElement>('chassis-select-dt-mat');
  const selectDiffType = byId<HTMLSelectElement>('chassis-select-diff-type');
  const selectDiffMat = byId<HTMLSelectElement>('chassis-select-diff-mat');
  const selectBrkType = byId<HTMLSelectElement>('chassis-select-brk-type');
  const selectBrkMat = byId<HTMLSelectElement>('chassis-select-brk-mat');
  const selectBrkFrontPistons = byId<HTMLSelectElement>('chassis-select-brk-front-pistons');
  const selectBrkRearPistons = byId<HTMLSelectElement>('chassis-select-brk-rear-pistons');
  const rangeBrakeFront = byId<HTMLInputElement>('chassis-range-brake-front');
  const rangeBrakeRear = byId<HTMLInputElement>('chassis-range-brake-rear');
  const selectSuspFront = byId<HTMLSelectElement>('chassis-select-susp-front');
  const selectSuspRear = byId<HTMLSelectElement>('chassis-select-susp-rear');
  const selectSuspMat = byId<HTMLSelectElement>('chassis-select-susp-mat');
  const rangeRideHeight = byId<HTMLInputElement>('chassis-range-ride-height');
  const selectWheelDesign = byId<HTMLSelectElement>('chassis-select-wheel-design');
  const selectWheelMat = byId<HTMLSelectElement>('chassis-select-wheel-material');
  const selectWheelFinish = byId<HTMLSelectElement>('chassis-select-wheel-finish');
  const selectTireCompound = byId<HTMLSelectElement>('chassis-select-tire-compound');
  const wheelRanges = [
    { input: byId<HTMLInputElement>('chassis-range-wheel-front'), id: 'wheel-front', key: 'wheel_front_in', unit: '"' },
    { input: byId<HTMLInputElement>('chassis-range-wheel-rear'), id: 'wheel-rear', key: 'wheel_rear_in', unit: '"' },
    { input: byId<HTMLInputElement>('chassis-range-tire-front-width'), id: 'tire-front-width', key: 'tire_front_width_mm', unit: ' mm' },
    { input: byId<HTMLInputElement>('chassis-range-tire-front-aspect'), id: 'tire-front-aspect', key: 'tire_front_aspect', unit: ' %' },
    { input: byId<HTMLInputElement>('chassis-range-tire-rear-width'), id: 'tire-rear-width', key: 'tire_rear_width_mm', unit: ' mm' },
    { input: byId<HTMLInputElement>('chassis-range-tire-rear-aspect'), id: 'tire-rear-aspect', key: 'tire_rear_aspect', unit: ' %' },
  ] as const;

  let currentLang: AppLang = appState.appLang || 'pt';
  let currentPage = 0;
  let brakeLatched = false;
  let shiftBrakeHeld = false;
  let wheelSpeedKmh = 0;
  let brakeHeat = 0;
  let measuredDynoTorqueNm = 0;
  let measuredDynoPowerKw = 0;
  let peakDynoTorqueNm = 0;
  let peakDynoPowerKw = 0;

  const isBrakingNow = () => brakeLatched || shiftBrakeHeld;

  function syncBrakeButtonUI() {
    if (!btnBrake) return;
    const t = CHASSIS_I18N[currentLang];
    const active = isBrakingNow();
    btnBrake.classList.toggle('ativo', active);
    btnBrake.setAttribute('aria-pressed', active ? 'true' : 'false');
    btnBrake.textContent = active ? t.brakeActive : t.brakeIdle;
    btnBrake.title = t.brakeTitle;
  }

  function releaseShiftBrake() {
    if (!shiftBrakeHeld) return;
    shiftBrakeHeld = false;
    syncBrakeButtonUI();
  }

  function formatMeasuredDynoText(): string {
    const t = CHASSIS_I18N[currentLang];
    if (measuredDynoTorqueNm > 0.5) {
      return `${Math.round(measuredDynoTorqueNm)} Nm · ${Math.round(measuredDynoPowerKw)} kW`;
    }
    if (peakDynoTorqueNm > 0.5 && wheelSpeedKmh > 1) {
      return `0 Nm (${t.peakWord} ${Math.round(peakDynoTorqueNm)})`;
    }
    return '0 Nm · 0 kW';
  }

  let engineOn = false;
  let spaceHeld = false;
  let starterStartAt = 0;
  let currentRpm = 0;
  let currentGear = 1;
  let maxGears = 6;
  let shiftCutUntil = 0;
  let shiftFlashUntil = 0;
  let lastManualShiftAt = -1e9;
  let lastAutoShiftAt = -1e9;

  interface CachedPowertrain {
    mode: EngineMode;
    iceCfg: IceConfig;
    evCfg: EvConfig;
    dynoPoints: DynoPoint[];
    peakPowerKw: number;
    peakTorqueNm: number;
    rotInertia: number;
    evEffPct?: number;
    powertrainWeightKg: number;
    idleRpm: number;
    maxRpm: number;
    gearboxType: string;
    gearboxSpeeds: number | string;
    finalDrive: number;
    gearRatios: number[];
    summary: string;
  }

  let ptCache: CachedPowertrain = {
    mode: 'ice',
    iceCfg: { ...DEFAULT_ICE_SAMPLE },
    evCfg: { ...DEFAULT_EV_SAMPLE },
    dynoPoints: [],
    peakPowerKw: 300,
    peakTorqueNm: 450,
    rotInertia: 0,
    powertrainWeightKg: 210,
    idleRpm: 880,
    maxRpm: 8200,
    gearboxType: DEFAULT_ICE_SAMPLE.gearbox_type,
    gearboxSpeeds: DEFAULT_ICE_SAMPLE.gearbox_speeds,
    finalDrive: DEFAULT_ICE_SAMPLE.final_drive,
    gearRatios: resolveGearRatios(6, undefined, false),
    summary: 'I6 · 3.00 L · Turbo',
  };

  function rebuildPowertrainCache(snap: EngineSnapshot | null) {
    const mode: EngineMode = snap?.mode || 'ice';
    if (mode === 'electric') {
      const evCfg: EvConfig = {
        ...DEFAULT_EV_SAMPLE,
        ...((snap?.config as Partial<EvConfig>) || {}),
      };
      const dyno = computeEvDyno(evCfg);
      const evPhys = computeEvPhysicalDimensionsAndWeight(evCfg);
      maxGears = getEvMaxGears(evCfg.gearbox_type, evCfg.gearbox_speeds);
      const gearRatios = resolveGearRatios(maxGears, evCfg.gear_ratios, true);
      if (maxGears <= 1) currentGear = 1;
      else if (currentGear > maxGears) currentGear = maxGears;
      ptCache = {
        mode: 'electric',
        iceCfg: { ...DEFAULT_ICE_SAMPLE },
        evCfg,
        dynoPoints: dyno.points,
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        rotInertia: dyno.rotInertia,
        evEffPct: dyno.effPct,
        powertrainWeightKg: evPhys.powertrainWeightKg,
        idleRpm: 0,
        maxRpm: evCfg.max_rpm || 16000,
        gearboxType: evCfg.gearbox_type,
        gearboxSpeeds: evCfg.gearbox_speeds,
        finalDrive: evCfg.final_drive || 9.73,
        gearRatios,
        summary: snap?.summary || `${evCfg.topology} · ${evCfg.motor_type}`,
      };
    } else {
      const hybridEnabled = mode === 'hybrid';
      const iceCfg: IceConfig = {
        ...DEFAULT_ICE_SAMPLE,
        ...((snap?.config as Partial<IceConfig>) || {}),
        hybrid_enabled: hybridEnabled,
      };
      const dyno = computeIceDyno(iceCfg, hybridEnabled);
      const icePhys = computeIcePhysicalDimensionsAndWeight(iceCfg);
      maxGears = getIceMaxGears(iceCfg.gearbox_type, iceCfg.gearbox_speeds);
      const gearRatios = resolveGearRatios(maxGears, iceCfg.gear_ratios, false);
      if (currentGear > maxGears) currentGear = maxGears;
      const idleRpm = iceCfg.combustivel?.includes('Diesel') ? 700 : 880;
      ptCache = {
        mode,
        iceCfg,
        evCfg: { ...DEFAULT_EV_SAMPLE },
        dynoPoints: dyno.points,
        peakPowerKw: dyno.peakPowerKw,
        peakTorqueNm: dyno.peakTorqueNm,
        rotInertia: dyno.rotInertia,
        powertrainWeightKg: icePhys.powertrainWeightKg,
        idleRpm,
        maxRpm: iceCfg.max_rpm || 7500,
        gearboxType: iceCfg.gearbox_type,
        gearboxSpeeds: iceCfg.gearbox_speeds,
        finalDrive: iceCfg.final_drive || 3.73,
        gearRatios,
        summary: snap?.summary || `${iceCfg.formato}${iceCfg.cilindros} · ${iceCfg.admissao}`,
      };
    }
  }

  /** The chassis as built: a tubular one grows around the engine of the page. */
  function builtChassis(cfg: ChassisConfig): ChassisConfig {
    return fitChassisToEngine(
      cfg,
      ptCache.mode === 'electric' ? null : ptCache.iceCfg,
      ptCache.mode === 'hybrid'
    );
  }

  function isChassisActive(): boolean {
    return appState.activePowertrainMode === 'chassis';
  }

  function releaseSpaceThrottle() {
    if (!spaceHeld) return;
    spaceHeld = false;
  }

  function syncEngineAndGearControlsUI(now = performance.now()) {
    const t = CHASSIS_I18N[currentLang];
    if (btnEnginePower) {
      btnEnginePower.classList.toggle('ligado', engineOn);
      btnEnginePower.setAttribute('aria-pressed', engineOn ? 'true' : 'false');
    }
    if (btnEnginePowerLabel) {
      btnEnginePowerLabel.textContent = engineOn ? t.engineOn : t.engineOff;
    }
    if (btnSaveCombo) {
      btnSaveCombo.textContent = t.saveComboBtn;
      btnSaveCombo.title = t.saveComboTitle;
    }
    const isSingleEv = ptCache.mode === 'electric' && maxGears <= 1;
    const isCont =
      ptCache.gearboxType === 'E-CVT' ||
      ptCache.gearboxType === 'E-CVT Planetária' ||
      String(ptCache.gearboxSpeeds) === 'Contínua';
    if (isSingleEv && currentGear !== 1) currentGear = 1;
    if (liveGearVal) {
      liveGearVal.textContent = formatGearLabel(currentGear, maxGears, isCont);
      liveGearVal.classList.toggle('is-neutral', currentGear === 0);
      liveGearVal.classList.toggle('gear-shifting', now < shiftFlashUntil);
    }
    if (btnGearDown) btnGearDown.disabled = isSingleEv || currentGear <= 0;
    if (btnGearUp) btnGearUp.disabled = isSingleEv || currentGear >= maxGears;
    tachGauge.update(currentRpm, ptCache.maxRpm, engineOn);
  }

  function shiftGear(delta: number, isManual = true) {
    const isEv = ptCache.mode === 'electric';
    if (isEv && maxGears <= 1) {
      currentGear = 1;
      syncEngineAndGearControlsUI();
      return;
    }
    const prevGear = currentGear;
    const nextGear = Math.max(0, Math.min(maxGears, prevGear + delta));
    if (nextGear === prevGear) return;

    const nowMs = performance.now();
    if (isManual) lastManualShiftAt = nowMs;
    else lastAutoShiftAt = nowMs;

    const behavior = isEv
      ? getEvGearboxBehavior(ptCache.evCfg.gearbox_type, ptCache.evCfg.diff_type, ptCache.finalDrive)
      : getIceGearboxBehavior(
          ptCache.iceCfg.gearbox_type,
          ptCache.iceCfg.clutch_type,
          ptCache.finalDrive,
          ptCache.iceCfg.clutch_count
        );

    if (engineOn || currentRpm > 20) {
      currentRpm = computeGearShiftRpm({
        currentRpm,
        idleRpm: ptCache.idleRpm,
        maxRpm: ptCache.maxRpm,
        prevGear,
        nextGear,
        maxGears,
        isEv,
        revMatchStrength: behavior.revMatchStrength,
        customRatios: ptCache.gearRatios,
      });
      if (engineOn && behavior.shiftCutMs > 0) {
        shiftCutUntil = nowMs + behavior.shiftCutMs;
      }
      if (!engineAudio.getState().muted) {
        engineAudio.unlock();
        engineAudio.playGearShift(nextGear > prevGear, behavior.shiftStyle);
      }
    }
    currentGear = nextGear;
    shiftFlashUntil = nowMs + 180;
    syncEngineAndGearControlsUI(nowMs);
  }

  function buildAudioIceSim(): IceEngineSim {
    return {
      on: engineOn,
      throttlePct: spaceHeld ? 100 : 0,
      spaceHeld,
      preSpaceThrottlePct: 0,
      currentRpm,
      idleRpm: ptCache.idleRpm,
      maxRpm: ptCache.maxRpm,
      inertiaFactor: 1,
      rotInertia: 1,
      slowMo: 1,
      currentGear,
      maxGears,
      shiftFlashUntil,
      unitMode: 'metric',
      dynoPoints: ptCache.dynoPoints,
      peakPowerKw: ptCache.peakPowerKw,
      peakPowerRpm: ptCache.maxRpm,
      peakTorqueNm: ptCache.peakTorqueNm,
      peakTorqueRpm: Math.round(ptCache.maxRpm * 0.65),
      icePeakPowerKw: ptCache.peakPowerKw,
      icePeakTorqueNm: ptCache.peakTorqueNm,
      evPeakPowerKw: ptCache.mode === 'hybrid' ? ptCache.iceCfg.emotor_kw || 0 : 0,
      hoverRpm: null,
    };
  }

  function buildAudioEvSim(): EvEngineSim {
    return {
      on: engineOn,
      throttlePct: spaceHeld ? 100 : 0,
      spaceHeld,
      preSpaceThrottlePct: 0,
      currentRpm,
      idleRpm: 0,
      maxRpm: ptCache.maxRpm,
      inertiaFactor: 1,
      rotInertia: 1,
      slowMo: 1,
      currentGear,
      maxGears,
      shiftFlashUntil,
      unitMode: 'metric',
      dynoPoints: ptCache.dynoPoints,
      peakPowerKw: ptCache.peakPowerKw,
      peakPowerRpm: Math.round(ptCache.maxRpm * 0.65),
      peakTorqueNm: ptCache.peakTorqueNm,
      peakTorqueRpm: 0,
      baseRpm: Math.round(ptCache.maxRpm * 0.4),
      effPct: 94,
      regenKw: 180,
      rotorIdealKg: 14.5,
      isRegening: isBrakingNow(),
      hoverRpm: null,
    };
  }

  const shell = byId<HTMLElement>('app-chassis')!;
  const tachGauge = createTachometerGauge(telRpmPill);

  const viewer = canvas
    ? new Chassis3DViewer(canvas, {
        isActiveMode: isChassisActive,
        isRollRunning: () => wheelSpeedKmh > 0.2,
        isBraking: isBrakingNow,
        isEngineOn: () => engineOn,
        getEngineRpm: () => (engineOn ? currentRpm : 0),
        getThrottlePct: () => (engineOn && spaceHeld ? 100 : 0),
        getGear: () => currentGear,
        getOutputDriveScale: () =>
          getOutputDriveScale(currentGear, maxGears, ptCache.mode === 'electric', 1, 0, ptCache.gearRatios),
        getWheelSpeedKmh: () => wheelSpeedKmh,
        getBrakeHeat: () => brakeHeat,
        onTick: (dt, now) => {
          const cfgNow = builtChassis(appState.getChassisConfig());
          const metrics = computeChassisMetrics(cfgNow);
          const isEv = ptCache.mode === 'electric';
          const effectiveThr = engineOn ? (spaceHeld ? 1.0 : 0.0) : 0;
          const inShiftCut = now < shiftCutUntil;
          const thr = inShiftCut ? 0.05 : effectiveThr;
          const coolRate = (metrics.thermalFadeResistancePct / 100) * 0.55;
          const chassisDyn = computeChassisTrackDynamics(cfgNow);
          const wheelRadiusM = chassisDyn.wheelRadiusM;
          const vehicleMassKg = Math.max(650, metrics.chassisTotalMassKg + ptCache.powertrainWeightKg);
          const simFlags = resolveSimPhysicsFlags(appState.getSimPhysicsMode());
          const effDrivetrain = simFlags.drivetrainLosses ? metrics.drivetrainEfficiency : 1.0;

          // Road-load dyno resistance driven by the active simulation physics preset's 9 flags
          const computeRoadAndRollerDragN = (speedMs: number) =>
            computeVehicleDragForceN({
              massKg: vehicleMassKg,
              cdA: chassisDyn.cdA,
              crr: chassisDyn.crr,
              speedMs,
              downforceClA: chassisDyn.downforceClA,
              flags: simFlags,
            }) +
            (simFlags.dynoRollers ? vehicleMassKg * (0.09 + 0.0008 * speedMs) : 0);

          const applyCoastResistance = (stepDt: number, extraEngineBrakeForceN = 0, massRef = vehicleMassKg) => {
            if (wheelSpeedKmh > 0.1) {
              const speedMs = wheelSpeedKmh / 3.6;
              const coastDecelMs2 = (computeRoadAndRollerDragN(speedMs) + extraEngineBrakeForceN) / massRef;
              wheelSpeedKmh = Math.max(0, wheelSpeedKmh - coastDecelMs2 * 3.6 * stepDt);
            } else {
              wheelSpeedKmh = 0;
            }
            brakeHeat = Math.max(0, brakeHeat - stepDt * (0.28 + coolRate));
          };

          const applyBraking = (stepDt: number) => {
            if (wheelSpeedKmh > 0.25) {
              const fadePenalty = simFlags.brakeFade
                ? brakeHeat * (1 - metrics.thermalFadeResistancePct / 135) * 0.22
                : 0;
              const effBrakeG = Math.max(0.45, metrics.brakeDecelG * (1 - fadePenalty));
              const speedMs = wheelSpeedKmh / 3.6;
              const roadDragMs2 = computeRoadAndRollerDragN(speedMs) / vehicleMassKg;
              const decelMs2 = effBrakeG * 9.81 + roadDragMs2;
              wheelSpeedKmh = Math.max(0, wheelSpeedKmh - decelMs2 * 3.6 * stepDt);
              brakeHeat = Math.min(
                1,
                brakeHeat +
                  stepDt *
                    (wheelSpeedKmh > 10 ? 0.92 : 0.22) *
                    (1.2 - metrics.thermalFadeResistancePct / 150)
              );
            } else {
              wheelSpeedKmh = 0;
              brakeHeat = Math.max(0, brakeHeat - stepDt * (0.28 + coolRate));
            }
          };

          measuredDynoTorqueNm = 0;
          measuredDynoPowerKw = 0;

          if (engineOn) {
            const ratioIdx = Math.max(0, Math.min(ptCache.gearRatios.length - 1, currentGear - 1));
            const activeRatio = currentGear >= 1 ? (ptCache.gearRatios[ratioIdx] ?? 1.0) : 0;
            const totalDriveRatio =
              currentGear >= 1
                ? Math.max(0.4, activeRatio * (ptCache.finalDrive || (isEv ? 9.73 : 3.73)))
                : 0;
            const wheelCircM = 2 * Math.PI * wheelRadiusM;

            const startingUp =
              !isEv &&
              starterStartAt > 0 &&
              !spaceHeld &&
              (() => {
                const startStep = evaluateIceStartupStep(Math.max(0, now - starterStartAt), {
                  idleRpm: ptCache.idleRpm,
                  maxRpm: ptCache.maxRpm,
                  cylinders: ptCache.iceCfg.cilindros,
                  isDiesel:
                    ptCache.iceCfg.combustivel === 'Diesel' ||
                    ptCache.iceCfg.combustivel === 'Biodiesel',
                  isWankel: ptCache.iceCfg.formato === 'WANKEL',
                });
                if (!startStep.active) {
                  starterStartAt = 0;
                  return false;
                }
                const blend = Math.min(1, dt * (startStep.phase === 'crank' ? 28 : 16));
                currentRpm += (startStep.rpm - currentRpm) * blend;
                if (isBrakingNow()) {
                  applyBraking(dt);
                } else {
                  applyCoastResistance(dt);
                }
                return true;
              })();

            if (!startingUp) {
              if (spaceHeld || isEv) starterStartAt = 0;

              if (isBrakingNow()) {
                applyBraking(dt);
                if (currentGear === 0) {
                  // In Neutral the engine is disconnected from the wheels/brakes and revs freely
                  const targetFreeRpm =
                    ptCache.idleRpm + thr * Math.max(500, ptCache.maxRpm - ptCache.idleRpm);
                  const rate = thr > 0.05 ? (isEv ? 14 : 9.5) : isEv ? 6 : 4.2;
                  currentRpm += (targetFreeRpm - currentRpm) * Math.min(1, dt * rate);
                } else if (wheelSpeedKmh > 2) {
                  const wheelRpm = (wheelSpeedKmh / 3.6 / wheelCircM) * 60;
                  const coupledRpm = wheelRpm * totalDriveRatio;
                  // Clutch disengaged or engine-braking down only: braking must never accelerate RPM upward
                  const targetBrakeRpm =
                    coupledRpm < currentRpm
                      ? Math.max(ptCache.idleRpm, coupledRpm)
                      : ptCache.idleRpm;
                  currentRpm = Math.min(
                    currentRpm,
                    currentRpm + (targetBrakeRpm - currentRpm) * Math.min(1, dt * 6.5)
                  );
                  if (!isEv && currentGear > 1 && coupledRpm < ptCache.idleRpm * 1.35 && now - lastAutoShiftAt > 350) {
                    currentGear = Math.max(1, currentGear - 1);
                    lastAutoShiftAt = now;
                  }
                } else {
                  currentRpm += (ptCache.idleRpm - currentRpm) * Math.min(1, dt * 6);
                }
              } else if (currentGear === 0) {
                applyCoastResistance(dt);
                const targetFreeRpm =
                  ptCache.idleRpm + thr * Math.max(500, ptCache.maxRpm - ptCache.idleRpm);
                const rate = thr > 0.05 ? (isEv ? 14 : 9.5) : isEv ? 6 : 4.2;
                currentRpm += (targetFreeRpm - currentRpm) * Math.min(1, dt * rate);
              } else {
                brakeHeat = Math.max(0, brakeHeat - dt * (0.28 + coolRate));
                const sample = ptCache.dynoPoints.length
                  ? sampleDynoAtRpm(ptCache.dynoPoints, Math.max(ptCache.idleRpm, currentRpm), !isEv)
                  : { torqueNm: ptCache.peakTorqueNm, powerKw: ptCache.peakPowerKw };

                if (thr > 0.02) {
                  const speedMs = wheelSpeedKmh / 3.6;
                  const gearRpmNow = ((speedMs / wheelCircM) * 60) * totalDriveRatio;
                  const revCutFactor =
                    gearRpmNow > ptCache.maxRpm
                      ? Math.max(0, Math.min(1, 1 - (gearRpmNow - ptCache.maxRpm) / (ptCache.maxRpm * 0.015)))
                      : 1;
                  const rawWheelForceN =
                    (sample.torqueNm * totalDriveRatio * effDrivetrain * thr * revCutFactor) /
                    wheelRadiusM;
                  // Downforce + launch grip limit tire traction dynamically when enabled
                  const downforceN = simFlags.aeroAppendages
                    ? 0.5 * 1.225 * chassisDyn.downforceClA * speedMs * speedMs
                    : 0;
                  const launchGrip = speedMs < 24 ? Math.max(0.82, metrics.launchGripMult) : 1.0;
                  const maxTractionForceN =
                    (vehicleMassKg * 9.81 + downforceN) * Math.min(2.25, chassisDyn.muBase * 1.05 * launchGrip);
                  const wheelForceN = simFlags.tireGripLimit
                    ? Math.min(rawWheelForceN, maxTractionForceN)
                    : rawWheelForceN;

                  // Freewheel dyno torque/power measurement at the hubs/rollers (reflects drivetrain efficiency & grip)
                  measuredDynoTorqueNm = Math.max(0, (wheelForceN * wheelRadiusM) / Math.max(0.4, totalDriveRatio));
                  measuredDynoPowerKw = Math.max(0, (wheelForceN * speedMs) / 1000);
                  if (measuredDynoTorqueNm > peakDynoTorqueNm) peakDynoTorqueNm = measuredDynoTorqueNm;
                  if (measuredDynoPowerKw > peakDynoPowerKw) peakDynoPowerKw = measuredDynoPowerKw;

                  const dragN = computeRoadAndRollerDragN(speedMs);
                  const effectiveMassKg = simFlags.rotationalInertia
                    ? computeEffectiveInertialMassKg(
                        vehicleMassKg,
                        totalDriveRatio,
                        metrics.unsprungWeightDeltaKg
                      )
                    : vehicleMassKg;
                  const accelMs2 = Math.max(-4.5, Math.min(26, (wheelForceN - dragN) / effectiveMassKg));
                  const vCurGearTopKmh = Math.max(
                    30,
                    (((ptCache.maxRpm * 1.015) / totalDriveRatio) * wheelCircM * 60) / 1000
                  );
                  wheelSpeedKmh = Math.max(0, Math.min(vCurGearTopKmh, wheelSpeedKmh + accelMs2 * 3.6 * dt));
                } else {
                  const speedMs = wheelSpeedKmh / 3.6;
                  const idleCreepKmh =
                    !isEv && currentGear === 1
                      ? Math.min(12, ((ptCache.idleRpm / Math.max(1, totalDriveRatio)) * wheelCircM * 60) / 1000)
                      : 0;
                  if (!isEv && wheelSpeedKmh < idleCreepKmh) {
                    wheelSpeedKmh = Math.min(
                      idleCreepKmh,
                      wheelSpeedKmh + (idleCreepKmh - wheelSpeedKmh) * Math.min(1, dt * 1.4)
                    );
                  } else {
                    const effectiveMassKg = simFlags.rotationalInertia
                      ? computeEffectiveInertialMassKg(
                          vehicleMassKg,
                          totalDriveRatio,
                          metrics.unsprungWeightDeltaKg
                        )
                      : vehicleMassKg;
                    const coupledRpmNow = (speedMs / wheelCircM) * 60 * totalDriveRatio;
                    const rpmLoadFrac = Math.max(0.22, Math.min(1.15, coupledRpmNow / Math.max(1500, ptCache.maxRpm)));
                    const engBrakeFrac = isEv ? 0.16 : 0.18;
                    const engBrakeTorqueNm = Math.max(14, ptCache.peakTorqueNm * engBrakeFrac * rpmLoadFrac);
                    const engBrakeForceN =
                      simFlags.engineBraking && speedMs > 1.0
                        ? (engBrakeTorqueNm * totalDriveRatio * (2 - effDrivetrain)) / wheelRadiusM
                        : 0;
                    applyCoastResistance(dt, engBrakeForceN, effectiveMassKg);
                  }
                }

                const wheelRpm = (wheelSpeedKmh / 3.6 / wheelCircM) * 60;
                const coupledRpm = wheelRpm * totalDriveRatio;
                const slipTarget =
                  thr > 0.05
                    ? Math.max(
                        coupledRpm,
                        ptCache.idleRpm + thr * Math.min(1800, ptCache.maxRpm * 0.25)
                      )
                    : Math.max(ptCache.idleRpm, coupledRpm);
                const clampedTarget = Math.min(ptCache.maxRpm * 0.995, slipTarget);
                const rpmBlendRate = thr > 0.05 ? 11 : 7.5;
                currentRpm += (clampedTarget - currentRpm) * Math.min(1, dt * rpmBlendRate);

                const behavior = isEv
                  ? getEvGearboxBehavior(ptCache.evCfg.gearbox_type, ptCache.evCfg.diff_type, ptCache.finalDrive)
                  : getIceGearboxBehavior(
                      ptCache.iceCfg.gearbox_type,
                      ptCache.iceCfg.clutch_type,
                      ptCache.finalDrive,
                      ptCache.iceCfg.clutch_count
                    );
                if (
                  !inShiftCut &&
                  behavior.autoShiftMode !== 'none' &&
                  behavior.autoShiftMode !== 'cvt' &&
                  now - lastManualShiftAt > 1400 &&
                  now - lastAutoShiftAt > 420
                ) {
                  const upThresh = behavior.autoShiftMode === 'full' && thr < 0.72 ? ptCache.maxRpm * 0.62 : ptCache.maxRpm * 0.93;
                  const downThresh = ptCache.maxRpm * 0.30;
                  if (thr > 0.20 && currentGear < maxGears && currentRpm >= upThresh) {
                    shiftGear(1, false);
                  } else if (currentGear > 1 && currentRpm <= downThresh && thr < 0.25) {
                    shiftGear(-1, false);
                  }
                }
              }
            }

            if (!engineAudio.getState().muted) {
              if (isEv) {
                engineAudio.updateEv(ptCache.evCfg, buildAudioEvSim());
              } else {
                engineAudio.updateIce(ptCache.iceCfg, buildAudioIceSim(), ptCache.mode === 'hybrid');
              }
            } else {
              engineAudio.silence();
            }
          } else {
            starterStartAt = 0;
            currentRpm = Math.max(0, currentRpm - dt * 2600);
            engineAudio.silence();
            if (isBrakingNow()) {
              applyBraking(dt);
            } else {
              applyCoastResistance(dt);
            }
          }

          if (wheelSpeedKmh < 0.5 && thr <= 0.02) {
            peakDynoTorqueNm = 0;
            peakDynoPowerKw = 0;
          }

          const speedEl = byId<HTMLElement>('chassis-tel-speed');
          if (speedEl) speedEl.textContent = `${Math.round(wheelSpeedKmh)} km/h`;
          const torqueEl = byId<HTMLElement>('chassis-tel-torque');
          if (torqueEl) torqueEl.textContent = formatMeasuredDynoText();
          if (liveRpmVal) liveRpmVal.textContent = `${Math.round(currentRpm)} RPM`;
          updateRpmRedlineVisual(telRpmPill, liveRpmVal, lblTelRpm, engineOn, currentRpm, ptCache.maxRpm);
          syncEngineAndGearControlsUI(now);
        },
      })
    : null;

  let explodedHandle: ExplodedInspectHandle | null = null;
  if (viewer) {
    explodedHandle = bindExplodedAndHoverControls({
      viewer,
      btnExploded,
      shellRootId: 'app-chassis',
      getLang: () => currentLang,
      getLabels: () => ({
        on: CHASSIS_I18N[currentLang].explodedOn,
        off: CHASSIS_I18N[currentLang].explodedOff,
        title: CHASSIS_I18N[currentLang].explodedTitle,
      }),
    });
  }

  // The right-hand column is gone: keeps resetView from panning the camera around it.
  byId<HTMLElement>('chassis-dashboard-main')?.classList.add('dyno-hidden');

  const menu = mountSideMenu(shell, CHASSIS_MENU, {
    onSelect: (categoryId) =>
      applyPage(categoryId === 'results' ? 5 : categoryId === 'tuner' ? 6 : 0),
    onInset: (inset) => {
      const dockH = byId<HTMLElement>('chassis-engine-dock')?.offsetHeight ?? 0;
      const panelW = shell.querySelector<HTMLElement>('.side-bottom-host')?.offsetWidth ?? 0;
      viewer?.setViewInset(besidePanelInset(inset, dockH, panelW, window.innerWidth, window.innerHeight));
    },
  });

  function applyPage(page: number) {
    currentPage = page;
    const isFineTunerPage = currentPage === 6;
    if (isChassisActive()) {
      document.body.classList.toggle('fine-tuner-page-open', isFineTunerPage);
      if (isFineTunerPage && !appState.isFineTunerEnabled()) {
        appState.setFineTunerEnabled(true);
      }
    }
    hooks.onPageChanged?.();
  }

  /** 5 is Results and 6 is Fine Tuner; any other number closes those two. */
  function setPage(pageIdx: number) {
    const page = pageIdx === 5 || pageIdx === 6 ? pageIdx : 0;
    if (page) menu.open(page === 5 ? 'results' : 'tuner', true);
    else if (currentPage) menu.open(null, true);
    applyPage(page);
  }

  function populateSelect<T extends string>(
    sel: HTMLSelectElement | null,
    specs: Record<T, ChassisOptionSpec<T>>,
    currentValue: T
  ) {
    if (!sel) return;
    const entries = Object.values(specs) as Array<ChassisOptionSpec<T>>;
    sel.innerHTML = entries
      .map((item) => `<option value="${item.id}">${getOptionLabel(item, currentLang)}</option>`)
      .join('');
    sel.value = currentValue;
  }

  function populatePistonsSelect(selectEl: HTMLSelectElement | null, currentCount: BrakePistonCount) {
    if (!selectEl) return;
    const isEn = currentLang === 'en';
    selectEl.innerHTML = BRAKE_PISTON_OPTIONS.map(
      (opt) => `<option value="${opt.count}">${isEn ? opt.labelEn : opt.labelPt}</option>`
    ).join('');
    selectEl.value = String(currentCount);
  }

  function populateAllSelects(cfg: ChassisConfig) {
    populateSelect(selectBodyType, CHASSIS_BODY_TYPE_SPECS, cfg.chassis_type);
    populateSelect(selectFrameType, CHASSIS_FRAME_TYPE_SPECS, cfg.frame_type);
    populateSelect(selectBodyMat, CHASSIS_MATERIAL_SPECS, cfg.chassis_material);
    populateSelect(selectDtType, DRIVETRAIN_TYPE_SPECS, cfg.drivetrain_type);
    populateSelect(selectDtMat, DRIVETRAIN_MATERIAL_SPECS, cfg.drivetrain_material);
    populateSelect(selectEngPos, ENGINE_POSITION_SPECS, cfg.engine_position);
    populateSelect(selectDiffType, DIFF_TYPE_SPECS, cfg.diff_type);
    populateSelect(selectDiffMat, DIFF_MATERIAL_SPECS, cfg.diff_material);
    populateSelect(selectBrkType, BRAKE_TYPE_SPECS, cfg.brake_type);
    populateSelect(selectBrkMat, BRAKE_MATERIAL_SPECS, cfg.brake_material);
    populatePistonsSelect(selectBrkFrontPistons, cfg.brake_front_pistons);
    populatePistonsSelect(selectBrkRearPistons, cfg.brake_rear_pistons);
    populateSelect(selectSuspFront, SUSPENSION_TYPE_SPECS, cfg.suspension_front_type || cfg.suspension_type);
    populateSelect(selectSuspRear, SUSPENSION_TYPE_SPECS, cfg.suspension_rear_type || cfg.suspension_type);
    populateSelect(selectSuspMat, SUSPENSION_MATERIAL_SPECS, cfg.suspension_material);
    if (rangeLength) rangeLength.value = String(cfg.vehicle_length_mm ?? 4620);
    if (rangeWidth) rangeWidth.value = String(cfg.vehicle_width_mm ?? 1880);
    if (rangeBallast) rangeBallast.value = String(cfg.curb_ballast_kg ?? 0);
    if (rangeWheelbase) rangeWheelbase.value = String(cfg.wheelbase_mm);
    if (rangeTrackWidth) rangeTrackWidth.value = String(cfg.track_width_mm);
    if (rangeWeightBal) rangeWeightBal.value = String(cfg.weight_balance_front_pct);
    if (rangeBrakeFront) rangeBrakeFront.value = String(cfg.brake_front_size_mm);
    if (rangeBrakeRear) rangeBrakeRear.value = String(cfg.brake_rear_size_mm);
    if (rangeRideHeight) rangeRideHeight.value = String(cfg.ride_height_mm);
    const wheels = wheelSetupOf(cfg);
    populateSelect(selectWheelDesign, WHEEL_DESIGN_SPECS, wheels.wheel_design);
    populateSelect(selectWheelMat, WHEEL_MATERIAL_SPECS, wheels.wheel_material);
    populateSelect(selectWheelFinish, WHEEL_FINISH_SPECS, wheels.wheel_finish);
    populateSelect(selectTireCompound, TIRE_COMPOUND_SPECS, wheels.tire_compound);
  }

  /** Wheel values, notes and summary card. The selects are set here too: a new body type changes them. */
  function syncWheelCards(cfg: ChassisConfig, setTxt: (id: string, val: string) => void) {
    const t = CHASSIS_I18N[currentLang];
    const isEn = currentLang === 'en';
    const w = wheelSetupOf(cfg);
    const fx = computeWheelEffects(cfg);
    if (selectWheelDesign) selectWheelDesign.value = w.wheel_design;
    if (selectWheelMat) selectWheelMat.value = w.wheel_material;
    if (selectWheelFinish) selectWheelFinish.value = w.wheel_finish;
    if (selectTireCompound) selectTireCompound.value = w.tire_compound;
    for (const r of wheelRanges) {
      // Snaps the slider back when the disc does not allow what was asked
      if (r.input) r.input.value = String(w[r.key]);
      setTxt(`chassis-val-${r.id}`, `${w[r.key]}${r.unit}`);
    }

    const bothAxles = (front: string, rear: string) =>
      front === rear ? front : `${t.frontShort}: ${front} · ${t.rearShort}: ${rear}`;
    const size = (width: number, aspect: number, rim: number) => `${width}/${aspect} R${rim}`;
    const fullSize = (width: number, aspect: number, rim: number) =>
      `${size(width, aspect, rim)} · Ø ${Math.round(2 * tireRadiusMm(rim, width, aspect))} mm`;

    const frontKg = `${fx.cornerMassKg.front.toFixed(1)} kg`;
    const rearKg = `${fx.cornerMassKg.rear.toFixed(1)} kg`;
    setTxt('chassis-mass-wheel', frontKg === rearKg ? frontKg : `${frontKg} / ${rearKg}`);

    const atMinRim = (disc: string, mm: number, rim: number) =>
      rim === minRimIn(mm, cfg.chassis_type)
        ? t.minRimText.replace('{disc}', disc).replace('{mm}', String(mm)).replace('{rim}', String(rim))
        : '';
    setTxt(
      'chassis-note-wheel',
      [
        `${bothAxles(`${w.wheel_front_in}"`, `${w.wheel_rear_in}"`)} — ${t.wheelCornerWord}: ${bothAxles(frontKg, rearKg)}.`,
        atMinRim(t.frontDiscWord, cfg.brake_front_size_mm, w.wheel_front_in),
        atMinRim(t.rearDiscWord, cfg.brake_rear_size_mm, w.wheel_rear_in),
      ]
        .filter(Boolean)
        .join(' ')
    );

    const compound = TIRE_COMPOUND_SPECS[w.tire_compound];
    const design = WHEEL_DESIGN_SPECS[w.wheel_design];
    const tireSizes = bothAxles(
      fullSize(w.tire_front_width_mm, w.tire_front_aspect, w.wheel_front_in),
      fullSize(w.tire_rear_width_mm, w.tire_rear_aspect, w.wheel_rear_in)
    );
    setTxt('chassis-note-tire', `${tireSizes} — ${isEn ? compound.noteEn : compound.notePt}`);

    setTxt(
      'chassis-sum-val-wheels',
      bothAxles(
        size(w.tire_front_width_mm, w.tire_front_aspect, w.wheel_front_in),
        size(w.tire_rear_width_mm, w.tire_rear_aspect, w.wheel_rear_in)
      )
    );
    setTxt(
      'chassis-sum-sub-wheels',
      `${getOptionLabel(design, currentLang)} · ${getOptionLabel(compound, currentLang)} · ${fx.totalMassKg.toFixed(1)} kg`
    );
  }

  function setBar(id: string, pct: number) {
    const el = byId<HTMLElement>(id);
    if (el) el.style.width = `${Math.max(8, Math.min(100, Math.round(pct)))}%`;
  }

  function syncTelemetryAndCards() {
    const cfg = appState.getChassisConfig();
    const built = builtChassis(cfg);
    const m = computeChassisMetrics(built);
    const t = CHASSIS_I18N[currentLang];
    const isEn = currentLang === 'en';

    const setTxt = (id: string, val: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = val;
    };

    const signKg = (v: number) => `${v > 0 ? '+' : v < 0 ? '' : '±'}${v.toFixed(1)} kg`;
    const signMm = (v: number) => `${v > 0 ? '+' : ''}${v} mm`;
    const balStr = `${cfg.weight_balance_front_pct}% ${t.frontShort} / ${100 - cfg.weight_balance_front_pct}% ${t.rearShort}`;

    const lenMm = cfg.vehicle_length_mm ?? 4620;
    const builtLenMm = built.vehicle_length_mm ?? 4620;
    const widMm = cfg.vehicle_width_mm ?? 1880;
    const ballastKg = cfg.curb_ballast_kg ?? 0;
    const engMassKg = Math.round(ptCache.powertrainWeightKg);
    const chassisMassKg = Math.round(m.chassisTotalMassKg);
    const combinedKg = engMassKg + chassisMassKg;

    const grownMm = built.wheelbase_mm - cfg.wheelbase_mm;
    const { formato, cilindros } = ptCache.iceCfg;
    const engName = formato === 'WANKEL' ? `${isEn ? 'Rotary' : 'Rotativo'} ${cilindros}` : `${formato}${cilindros}`;
    const metres = (mm: number) => (mm / 1000).toFixed(2);

    setTxt(
      'chassis-val-length',
      builtLenMm !== lenMm ? `${metres(lenMm)} → ${metres(builtLenMm)} m` : `${metres(lenMm)} m`
    );
    setTxt('chassis-val-width', `${(widMm / 1000).toFixed(2)} m`);
    setTxt('chassis-val-ballast', signKg(ballastKg).replace('.0', ''));
    setTxt(
      'chassis-val-wheelbase',
      grownMm ? `${cfg.wheelbase_mm} → ${built.wheelbase_mm} mm (${engName})` : `${cfg.wheelbase_mm} mm`
    );
    // Both follow each other: the frame picks the engine position and the position picks the tubular frame
    if (selectFrameType) selectFrameType.value = cfg.frame_type;
    if (selectEngPos) selectEngPos.value = cfg.engine_position;
    setTxt('chassis-val-track-width', `${cfg.track_width_mm} mm`);
    setTxt('chassis-val-weight-balance', balStr);
    setTxt('chassis-val-brake-front', `${cfg.brake_front_size_mm} mm`);
    setTxt('chassis-val-brake-rear', `${cfg.brake_rear_size_mm} mm`);
    setTxt('chassis-val-ride-height', signMm(cfg.ride_height_mm));
    if (rangeLength) rangeLength.value = String(lenMm);
    if (rangeWidth) rangeWidth.value = String(widMm);
    if (rangeBallast) rangeBallast.value = String(ballastKg);
    if (rangeWheelbase) rangeWheelbase.value = String(cfg.wheelbase_mm);
    if (rangeTrackWidth) rangeTrackWidth.value = String(cfg.track_width_mm);
    if (rangeWeightBal) rangeWeightBal.value = String(cfg.weight_balance_front_pct);
    if (rangeBrakeFront) rangeBrakeFront.value = String(cfg.brake_front_size_mm);
    if (rangeBrakeRear) rangeBrakeRear.value = String(cfg.brake_rear_size_mm);
    if (rangeRideHeight) rangeRideHeight.value = String(cfg.ride_height_mm);

    setTxt('chassis-mass-body', `${m.chassisBodyMassKg.toFixed(0)} kg`);
    setTxt('chassis-mass-curb', `${combinedKg.toLocaleString()} kg Curb`);
    setTxt(
      'chassis-note-curb',
      `${metres(builtLenMm)} m (L) × ${(widMm / 1000).toFixed(2)} m (W) · ${balStr}`
    );
    setTxt('chassis-mass-dt', `${m.componentMassKg.drivetrain.toFixed(1)} kg`);
    setTxt('chassis-mass-diff', `${m.componentMassKg.diff.toFixed(1)} kg`);
    setTxt('chassis-mass-brk', `${m.componentMassKg.brakes.toFixed(1)} kg`);
    setTxt('chassis-mass-susp', `${m.componentMassKg.suspension.toFixed(1)} kg`);

    const bodySpec = CHASSIS_BODY_TYPE_SPECS[cfg.chassis_type];
    const frameSpec = CHASSIS_FRAME_TYPE_SPECS[cfg.frame_type];
    const bodyMatSpec = CHASSIS_MATERIAL_SPECS[cfg.chassis_material];
    const suFrontSpec = SUSPENSION_TYPE_SPECS[cfg.suspension_front_type || cfg.suspension_type];
    const suRearSpec = SUSPENSION_TYPE_SPECS[cfg.suspension_rear_type || cfg.suspension_type];
    const grownNote = !grownMm
      ? ''
      : isEn
        ? `. Wheelbase stretched ${grownMm} mm to fit the ${engName}`
        : `. Entre-eixos aumentado ${grownMm} mm para caber o ${engName}`;
    setTxt(
      'chassis-note-body',
      `${isEn ? bodyMatSpec.labelEn : bodyMatSpec.labelPt} — ${isEn ? frameSpec.noteEn : frameSpec.notePt}${grownNote}`
    );

    setTxt(
      'chassis-note-dt',
      `${ptCache.summary} · ${ptCache.gearboxType} (${ptCache.finalDrive.toFixed(2)}:1) — ${
        isEn ? DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type].noteEn : DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type].notePt
      }`
    );
    setTxt(
      'chassis-note-diff',
      isEn ? DIFF_TYPE_SPECS[cfg.diff_type].noteEn : DIFF_TYPE_SPECS[cfg.diff_type].notePt
    );
    setTxt(
      'chassis-note-brk',
      isEn ? BRAKE_TYPE_SPECS[cfg.brake_type].noteEn : BRAKE_TYPE_SPECS[cfg.brake_type].notePt
    );
    setTxt(
      'chassis-note-susp',
      suFrontSpec.id === suRearSpec.id
        ? (isEn ? suFrontSpec.noteEn : suFrontSpec.notePt)
        : `F: ${isEn ? suFrontSpec.labelEn : suFrontSpec.labelPt} / ${t.rearShort}: ${isEn ? suRearSpec.labelEn : suRearSpec.labelPt}`
    );

    setTxt('chassis-tel-speed', `${Math.round(wheelSpeedKmh)} km/h`);
    setTxt('chassis-tel-torque', formatMeasuredDynoText());
    setTxt('chassis-tel-launch', `×${m.launchGripMult.toFixed(2)}`);
    const zeroTo100 = computeZeroTo100Sec({
      mode: ptCache.mode,
      peakPowerKw: ptCache.peakPowerKw,
      peakTorqueNm: ptCache.peakTorqueNm,
      idleRpm: ptCache.idleRpm,
      maxRpm: ptCache.maxRpm,
      dynoPoints: ptCache.dynoPoints,
      iceConfig: ptCache.iceCfg,
      evConfig: ptCache.evCfg,
      chassisConfig: cfg,
      customGearRatios: ptCache.gearRatios,
      rotInertia: ptCache.rotInertia,
      evEffPct: ptCache.evEffPct,
    });
    setTxt('chassis-tel-accel', zeroTo100 ? `${zeroTo100.toFixed(1)} s` : '—');
    setTxt('chassis-tel-lat', `×${m.lateralGripMult.toFixed(2)} G`);

    setTxt('chassis-score-badge', `SCORE ${m.chassisScore} / 100`);
    setTxt('chassis-bar-val-launch', `×${m.launchGripMult.toFixed(2)}`);
    setTxt('chassis-bar-val-brake', `${m.brakeDecelG.toFixed(2)} G`);
    setTxt('chassis-bar-val-corner', `×${m.lateralGripMult.toFixed(2)}`);
    setTxt('chassis-bar-val-fade', `${m.thermalFadeResistancePct}%`);

    setBar('chassis-bar-fill-launch', ((m.launchGripMult - 0.75) / 0.7) * 100);
    setBar('chassis-bar-fill-brake', ((m.brakeDecelG - 0.75) / 0.95) * 100);
    setBar('chassis-bar-fill-corner', ((m.lateralGripMult - 0.8) / 0.5) * 100);
    setBar('chassis-bar-fill-fade', m.thermalFadeResistancePct);

    const combinedT = combinedKg / 1000;
    const peakKw = Math.max(1, ptCache.peakPowerKw);
    const peakHp = peakKw * 1.34102209;
    const hpPerT = Math.round(peakHp / combinedT);
    const kwPerT = Math.round(peakKw / combinedT);
    const kgPerHp = combinedKg / Math.max(1, peakHp);
    const nmPerT = Math.round(ptCache.peakTorqueNm / combinedT);
    const dtLabel = isEn ? DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type].labelEn : DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type].labelPt;
    const diffLabel = isEn ? DIFF_TYPE_SPECS[cfg.diff_type].labelEn : DIFF_TYPE_SPECS[cfg.diff_type].labelPt;
    const suspLabel =
      suFrontSpec.id === suRearSpec.id
        ? (isEn ? suFrontSpec.labelEn : suFrontSpec.labelPt)
        : `F: ${isEn ? suFrontSpec.labelEn : suFrontSpec.labelPt} / ${t.rearShort}: ${isEn ? suRearSpec.labelEn : suRearSpec.labelPt}`;
    const brkLabel = isEn ? BRAKE_TYPE_SPECS[cfg.brake_type].labelEn : BRAKE_TYPE_SPECS[cfg.brake_type].labelPt;
    const brkMatLabel = isEn ? BRAKE_MATERIAL_SPECS[cfg.brake_material].labelEn : BRAKE_MATERIAL_SPECS[cfg.brake_material].labelPt;

    setTxt('chassis-sum-val-combined', `${combinedKg.toLocaleString()} kg · ${combinedT.toFixed(2)} t`);
    setTxt(
      'chassis-sum-sub-combined',
      isEn
        ? `Engine/Box ${engMassKg} kg + Chassis ${chassisMassKg} kg (${balStr}) · Δ ${signKg(m.totalWeightDeltaKg)} · ${t.unsprungWord} ${signKg(m.unsprungWeightDeltaKg)}`
        : `Motor/Cx ${engMassKg} kg + Chassis ${chassisMassKg} kg (${balStr}) · Δ ${signKg(m.totalWeightDeltaKg)} · ${t.unsprungWord} ${signKg(m.unsprungWeightDeltaKg)}`
    );
    setTxt('chassis-sum-val-pw', `${hpPerT} hp/t · ${kwPerT} kW/t`);
    setTxt('chassis-sum-sub-pw', `${kgPerHp.toFixed(2)} kg/hp · ${nmPerT} Nm/t (${Math.round(peakHp)} hp)`);
    setTxt(
      'chassis-sum-val-frame',
      `${isEn ? bodySpec.labelEn : bodySpec.labelPt} · ${isEn ? frameSpec.labelEn : frameSpec.labelPt}`
    );
    setTxt(
      'chassis-sum-sub-frame',
      `${isEn ? bodyMatSpec.labelEn : bodyMatSpec.labelPt} · ${metres(builtLenMm)}m × ${(widMm / 1000).toFixed(2)}m (${built.wheelbase_mm}×${cfg.track_width_mm})`
    );
    setTxt(
      'chassis-sum-val-powertrain',
      `${ptCache.summary} · ${cfg.drivetrain_type}`
    );
    setTxt(
      'chassis-sum-sub-powertrain',
      `${dtLabel} · ${t.effPrefix} ${(m.drivetrainEfficiency * 100).toFixed(1)}% (${t.lossPrefix} ${m.drivetrainLossPct.toFixed(1)}%) · ${t.launchWord} ×${m.launchGripMult.toFixed(2)}`
    );
    setTxt('chassis-sum-val-handling', `${diffLabel} · ${suspLabel}`);
    setTxt(
      'chassis-sum-sub-handling',
      `${t.latWord} ×${m.lateralGripMult.toFixed(2)} G · ${signMm(cfg.ride_height_mm)} · Score ${m.chassisScore}/100`
    );
    setTxt('chassis-sum-val-brakes', `${brkLabel} · ${m.brakeDistance100To0M.toFixed(1)} m`);
    setTxt(
      'chassis-sum-sub-brakes',
      `${brkMatLabel} · ${cfg.brake_front_size_mm}/${cfg.brake_rear_size_mm} mm · ${cfg.brake_front_pistons}/${cfg.brake_rear_pistons}P · ${m.brakeDecelG.toFixed(2)}G (${t.fadeWord} ${m.thermalFadeResistancePct}%)`
    );

    syncWheelCards(cfg, setTxt);
    syncBrakeButtonUI();
    syncEngineAndGearControlsUI();
  }

  function applyLanguage() {
    const t = CHASSIS_I18N[currentLang];
    const setTxt = (id: string, val: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = val;
    };
    setTxt('chassis-btn-back-motor', t.backMotor);
    setTxt('chassis-btn-back-launcher', t.backLauncher);
    setTxt('chassis-btn-3d-autorotate', t.autoRotate);
    setTxt('chassis-btn-3d-reset', t.resetView);
    setTxt('chassis-tel-title', t.panelTitle);
    setTxt('chassis-bar-lbl-launch', t.barLaunch);
    setTxt('chassis-bar-lbl-brake', t.barBrake);
    setTxt('chassis-bar-lbl-corner', t.barCorner);
    setTxt('chassis-bar-lbl-fade', t.barFade);
    setTxt('chassis-lbl-tel-rpm', t.telRpmLbl);
    setTxt('chassis-lbl-tel-gear', t.telGearLbl);
    if (telGearPill) telGearPill.title = t.gearTitle;
    if (btnGearDown) {
      btnGearDown.title = t.gearDownTitle;
      btnGearDown.setAttribute('aria-label', t.gearDownTitle);
    }
    if (btnGearUp) {
      btnGearUp.title = t.gearUpTitle;
      btnGearUp.setAttribute('aria-label', t.gearUpTitle);
    }
    setTxt('chassis-lbl-tel-speed', t.telSpeedLbl);
    setTxt('chassis-lbl-tel-torque', t.telTorqueLbl);
    setTxt('chassis-lbl-tel-launch', t.telLaunchLbl);
    setTxt('chassis-lbl-tel-accel', t.telAccelLbl);
    setTxt('chassis-lbl-tel-lat', t.telLatLbl);
    setTxt('chassis-lbl-body-type', t.lblBodyType);
    setTxt('chassis-lbl-frame-type', t.lblFrameType);
    setTxt('chassis-lbl-body-mat', t.lblBodyMat);
    setTxt('chassis-lbl-length', t.lblLength);
    setTxt('chassis-lbl-width', t.lblWidth);
    setTxt('chassis-lbl-ballast', t.lblBallast);
    setTxt('chassis-sum-lbl-combined', t.sumCombinedLbl);
    setTxt('chassis-sum-lbl-pw', t.sumPwLbl);
    setTxt('chassis-sum-lbl-frame', t.sumFrameLbl);
    setTxt('chassis-sum-lbl-powertrain', t.sumPowertrainLbl);
    setTxt('chassis-sum-lbl-handling', t.sumHandlingLbl);
    setTxt('chassis-sum-lbl-brakes', t.sumBrakesLbl);
    setTxt('chassis-lbl-wheelbase', t.lblWheelbase);
    setTxt('chassis-lbl-track-width', t.lblTrackWidth);
    setTxt('chassis-lbl-dt-type', t.lblDtType);
    setTxt('chassis-lbl-dt-mat', t.lblDtMat);
    setTxt('chassis-lbl-eng-pos', t.lblEngPos);
    setTxt('chassis-lbl-weight-balance', t.lblWeightBal);
    setTxt('chassis-lbl-diff-type', t.lblDiffType);
    setTxt('chassis-lbl-diff-mat', t.lblDiffMat);
    setTxt('chassis-lbl-brk-type', t.lblBrkType);
    setTxt('chassis-lbl-brk-mat', t.lblBrkMat);
    setTxt('chassis-lbl-brk-front-pistons', t.lblBrkFrontPistons);
    setTxt('chassis-lbl-brk-rear-pistons', t.lblBrkRearPistons);
    setTxt('chassis-lbl-brake-front', t.lblBrakeFront);
    setTxt('chassis-lbl-brake-rear', t.lblBrakeRear);
    setTxt('chassis-lbl-susp-front', t.lblSuspFront);
    setTxt('chassis-lbl-susp-rear', t.lblSuspRear);
    setTxt('chassis-lbl-susp-mat', t.lblSuspMat);
    setTxt('chassis-lbl-ride-height', t.lblRideHeight);
    setTxt('chassis-lbl-wheel-design', t.lblWheelDesign);
    setTxt('chassis-lbl-wheel-material', t.lblWheelMat);
    setTxt('chassis-lbl-wheel-finish', t.lblWheelFinish);
    setTxt('chassis-lbl-tire-compound', t.lblTireCompound);
    setTxt('chassis-lbl-wheel-front', t.lblWheelFront);
    setTxt('chassis-lbl-wheel-rear', t.lblWheelRear);
    setTxt('chassis-lbl-tire-front-width', t.lblTireFrontWidth);
    setTxt('chassis-lbl-tire-front-aspect', t.lblTireFrontAspect);
    setTxt('chassis-lbl-tire-rear-width', t.lblTireRearWidth);
    setTxt('chassis-lbl-tire-rear-aspect', t.lblTireRearAspect);
    setTxt('chassis-sum-lbl-wheels', t.sumWheelsLbl);

    if (btnCutaway && viewer) {
      btnCutaway.textContent = viewer.cutaway ? t.cutawayOn : t.cutawayOff;
    }
    syncSimPhysicsSelect();
    explodedHandle?.syncUI();
    populateAllSelects(appState.getChassisConfig());
    syncTelemetryAndCards();
    // After the selects are filled: the bar measures their options.
    menu.setLang(currentLang);
  }

  function syncSimPhysicsSelect() {
    if (!selectPhysicsMode) return;
    const mode = appState.getSimPhysicsMode();
    const ct = LAUNCHER_I18N[currentLang];
    Array.from(selectPhysicsMode.options).forEach((opt) => {
      const k = opt.value as SimPhysicsMode;
      if (ct.simPhysicsOpts[k]) opt.textContent = ct.simPhysicsOpts[k];
    });
    selectPhysicsMode.value = mode;
    selectPhysicsMode.title = ct.simPhysicsTitles[mode] || '';
    selectPhysicsMode.classList.toggle('is-custom-mode', mode !== 'realistic');
  }

  selectPhysicsMode?.addEventListener('change', () => {
    appState.setSimPhysicsMode(selectPhysicsMode.value as SimPhysicsMode);
  });
  appState.onSimPhysicsModeChange(() => syncSimPhysicsSelect());

  function applyConfigUpdate(patch: Partial<ChassisConfig>) {
    const next = appState.setChassisConfig(patch);
    viewer?.setConfig(next);
    syncTelemetryAndCards();
    hooks.onStateUpdated?.();
  }

  /** Untouched stock wheels are cleared, so that sanitize picks them again for the new body or discs. */
  function clearedStockWheels(cfg: ChassisConfig): Partial<ChassisConfig> | null {
    return isStockWheels(cfg)
      ? Object.fromEntries(Object.keys(STOCK_WHEELS[cfg.chassis_type]).map((k) => [k, undefined]))
      : null;
  }

  /** A bigger disc takes the rim up with it, keeping the outer size of the tyre. */
  function applyBrakeSize(patch: Partial<ChassisConfig>) {
    const cfg = appState.getChassisConfig();
    applyConfigUpdate({ ...patch, ...(clearedStockWheels(cfg) ?? growWheelsForBrakes({ ...cfg, ...patch })) });
  }

  selectBodyType?.addEventListener('change', () => {
    applyConfigUpdate({
      ...clearedStockWheels(appState.getChassisConfig()),
      chassis_type: selectBodyType.value as ChassisBodyType,
    });
  });
  selectFrameType?.addEventListener('change', () => {
    const frame = selectFrameType.value as ChassisFrameType;
    // A tubular chassis is chosen by where the engine sits, so picking one moves the engine to match
    const inFront = appState.getChassisConfig().engine_position === 'front';
    const pos: EnginePosition | null =
      frame === 'tubular_spaceframe' && !inFront ? 'front' : frame === 'tubular_mid' && inFront ? 'mid_rear' : null;
    applyConfigUpdate({
      frame_type: frame,
      ...(pos ? { engine_position: pos, weight_balance_front_pct: ENGINE_POSITION_SPECS[pos].defaultFrontPct } : {}),
    });
  });
  selectBodyMat?.addEventListener('change', () =>
    applyConfigUpdate({ chassis_material: selectBodyMat.value as ChassisMaterial })
  );
  if (rangeLength) {
    const onLen = () => applyConfigUpdate({ vehicle_length_mm: Number(rangeLength.value) });
    rangeLength.addEventListener('input', onLen);
    rangeLength.addEventListener('change', onLen);
  }
  if (rangeWidth) {
    const onWid = () => applyConfigUpdate({ vehicle_width_mm: Number(rangeWidth.value) });
    rangeWidth.addEventListener('input', onWid);
    rangeWidth.addEventListener('change', onWid);
  }
  if (rangeBallast) {
    const onBalKg = () => applyConfigUpdate({ curb_ballast_kg: Number(rangeBallast.value) });
    rangeBallast.addEventListener('input', onBalKg);
    rangeBallast.addEventListener('change', onBalKg);
  }
  if (rangeWheelbase) {
    const onWb = () => applyConfigUpdate({ wheelbase_mm: Number(rangeWheelbase.value) });
    rangeWheelbase.addEventListener('input', onWb);
    rangeWheelbase.addEventListener('change', onWb);
  }
  if (rangeTrackWidth) {
    const onTw = () => applyConfigUpdate({ track_width_mm: Number(rangeTrackWidth.value) });
    rangeTrackWidth.addEventListener('input', onTw);
    rangeTrackWidth.addEventListener('change', onTw);
  }
  selectDtType?.addEventListener('change', () =>
    applyConfigUpdate({ drivetrain_type: selectDtType.value as DrivetrainType })
  );
  selectDtMat?.addEventListener('change', () =>
    applyConfigUpdate({ drivetrain_material: selectDtMat.value as DrivetrainMaterial })
  );
  selectEngPos?.addEventListener('change', () => {
    const pos = selectEngPos.value as EnginePosition;
    const defaultFrontPct = ENGINE_POSITION_SPECS[pos]?.defaultFrontPct ?? 50;
    applyConfigUpdate({ engine_position: pos, weight_balance_front_pct: defaultFrontPct });
  });
  if (rangeWeightBal) {
    const onBal = () =>
      applyConfigUpdate({ weight_balance_front_pct: Number(rangeWeightBal.value) });
    rangeWeightBal.addEventListener('input', onBal);
    rangeWeightBal.addEventListener('change', onBal);
  }
  selectDiffType?.addEventListener('change', () =>
    applyConfigUpdate({ diff_type: selectDiffType.value as DifferentialType })
  );
  selectDiffMat?.addEventListener('change', () =>
    applyConfigUpdate({ diff_material: selectDiffMat.value as DifferentialMaterial })
  );
  // Brake type, material, piston count, and front/rear disc diameters are 100% independent
  selectBrkType?.addEventListener('change', () =>
    applyConfigUpdate({ brake_type: selectBrkType.value as BrakeType })
  );
  selectBrkMat?.addEventListener('change', () =>
    applyConfigUpdate({ brake_material: selectBrkMat.value as BrakeMaterial })
  );
  selectBrkFrontPistons?.addEventListener('change', () =>
    applyConfigUpdate({ brake_front_pistons: Number(selectBrkFrontPistons.value) as BrakePistonCount })
  );
  selectBrkRearPistons?.addEventListener('change', () =>
    applyConfigUpdate({ brake_rear_pistons: Number(selectBrkRearPistons.value) as BrakePistonCount })
  );
  if (rangeBrakeFront) {
    const onBF = () => applyBrakeSize({ brake_front_size_mm: Number(rangeBrakeFront.value) });
    rangeBrakeFront.addEventListener('input', onBF);
    rangeBrakeFront.addEventListener('change', onBF);
  }
  if (rangeBrakeRear) {
    const onBR = () => applyBrakeSize({ brake_rear_size_mm: Number(rangeBrakeRear.value) });
    rangeBrakeRear.addEventListener('input', onBR);
    rangeBrakeRear.addEventListener('change', onBR);
  }
  selectWheelDesign?.addEventListener('change', () =>
    applyConfigUpdate({ wheel_design: selectWheelDesign.value as WheelDesign })
  );
  selectWheelMat?.addEventListener('change', () =>
    applyConfigUpdate({ wheel_material: selectWheelMat.value as WheelMaterial })
  );
  selectWheelFinish?.addEventListener('change', () =>
    applyConfigUpdate({ wheel_finish: selectWheelFinish.value as WheelFinish })
  );
  selectTireCompound?.addEventListener('change', () =>
    applyConfigUpdate({ tire_compound: selectTireCompound.value as TireCompound })
  );
  for (const { input, key } of wheelRanges) {
    if (!input) continue;
    const onWheelRange = () => applyConfigUpdate({ [key]: Number(input.value) });
    input.addEventListener('input', onWheelRange);
    input.addEventListener('change', onWheelRange);
  }
  selectSuspFront?.addEventListener('change', () => {
    const st = selectSuspFront.value as SuspensionType;
    const defaultH = SUSPENSION_TYPE_SPECS[st]?.rideHeightMm ?? -15;
    applyConfigUpdate({ suspension_front_type: st, suspension_type: st, ride_height_mm: defaultH });
  });
  selectSuspRear?.addEventListener('change', () => {
    const st = selectSuspRear.value as SuspensionType;
    applyConfigUpdate({ suspension_rear_type: st });
  });
  selectSuspMat?.addEventListener('change', () =>
    applyConfigUpdate({ suspension_material: selectSuspMat.value as SuspensionMaterial })
  );
  if (rangeRideHeight) {
    const onHeight = () =>
      applyConfigUpdate({ ride_height_mm: Number(rangeRideHeight.value) });
    rangeRideHeight.addEventListener('input', onHeight);
    rangeRideHeight.addEventListener('change', onHeight);
  }

  btnBackMotorTop?.addEventListener('click', () => hooks.onBackToEngine());
  btnBackLauncher?.addEventListener('click', () => hooks.onShowLauncher());

  btnCutaway?.addEventListener('click', () => {
    if (!viewer) return;
    viewer.cutaway = !viewer.cutaway;
    viewer._needsRender = true;
    btnCutaway.classList.toggle('ativo', viewer.cutaway);
    btnCutaway.setAttribute('aria-pressed', viewer.cutaway ? 'true' : 'false');
    btnCutaway.textContent =
      CHASSIS_I18N[currentLang][viewer.cutaway ? 'cutawayOn' : 'cutawayOff'];
  });

  btnAutoRotate?.addEventListener('click', () => {
    if (!viewer) return;
    viewer.autoRotate = !viewer.autoRotate;
    btnAutoRotate.classList.toggle('ativo', viewer.autoRotate);
    btnAutoRotate.setAttribute('aria-pressed', viewer.autoRotate ? 'true' : 'false');
  });

  btnResetView?.addEventListener('click', () => viewer?.resetView());

  btnSaveCombo?.addEventListener('click', () => hooks.onOpenSaveWithChassis?.());

  btnBrake?.addEventListener('click', (e) => {
    brakeLatched = !brakeLatched;
    if (e.detail > 0) btnBrake.blur();
    syncBrakeButtonUI();
  });

  btnEnginePower?.addEventListener('click', () => {
    engineOn = !engineOn;
    if (engineOn) {
      if (!engineAudio.getState().muted) engineAudio.unlock();
      if (ptCache.mode === 'electric') {
        starterStartAt = 0;
        currentRpm = 0;
      } else {
        starterStartAt = performance.now();
        currentRpm = 0;
      }
    } else {
      starterStartAt = 0;
      releaseSpaceThrottle();
      engineAudio.silence();
    }
    syncEngineAndGearControlsUI();
  });

  btnGearDown?.addEventListener('click', () => shiftGear(-1));
  btnGearUp?.addEventListener('click', () => shiftGear(1));

  const releaseInputs = () => {
    releaseSpaceThrottle();
    releaseShiftBrake();
  };
  window.addEventListener('blur', releaseInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseInputs();
  });
  window.addEventListener('keydown', (e) => {
    if (!isChassisActive()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement as HTMLElement | null;
    const isTypingField =
      active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT');
    if (isTypingField) return;

    if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (!shiftBrakeHeld) {
        shiftBrakeHeld = true;
        syncBrakeButtonUI();
      }
      return;
    }
    if ((e.code === 'KeyQ' || e.key.toLowerCase() === 'q') && !e.repeat) {
      if (ptCache.mode === 'electric' && maxGears <= 1) return;
      e.preventDefault();
      shiftGear(-1);
      return;
    }
    if ((e.code === 'KeyE' || e.key.toLowerCase() === 'e') && !e.repeat) {
      if (ptCache.mode === 'electric' && maxGears <= 1) return;
      e.preventDefault();
      shiftGear(1);
      return;
    }
    if (e.code === 'Space' && engineOn) {
      if (
        active &&
        active !== document.body &&
        active !== canvas &&
        active.id !== 'chassis-motor-bg-stage'
      ) {
        return;
      }
      if (e.cancelable) e.preventDefault();
      if (!engineAudio.getState().muted) engineAudio.unlock();
      spaceHeld = true;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') releaseSpaceThrottle();
    if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      releaseShiftBrake();
    }
  });

  window.addEventListener('resize', () => {
    if (isChassisActive()) viewer?.resize();
  });

  rebuildPowertrainCache(hooks.getActiveEngineSnapshot?.() || null);
  applyLanguage();
  setPage(0);

  return {
    activate(lang: AppLang) {
      currentLang = lang === 'en' ? 'en' : 'pt';
      const cfg = appState.getChassisConfig();
      const snap = hooks.getActiveEngineSnapshot?.() || null;
      rebuildPowertrainCache(snap);
      if (viewer) {
        viewer.config = { ...cfg };
        viewer.engineSnapshot = snap;
        viewer.rebuildScene();
      }
      if (!appState.isFineTunerEnabled() && currentPage === 6) {
        setPage(0);
      } else {
        setPage(currentPage);
      }
      applyLanguage();
      viewer?.resize();
      viewer?.resumeLoop();
      explodedHandle?.syncUI();
    },
    deactivate() {
      brakeLatched = false;
      shiftBrakeHeld = false;
      starterStartAt = 0;
      releaseSpaceThrottle();
      syncBrakeButtonUI();
      engineAudio.silence();
      if (engineOn) {
        engineOn = false;
        currentRpm = 0;
        syncEngineAndGearControlsUI();
      }
      document.body.classList.remove('fine-tuner-page-open');
      explodedHandle?.clear();
    },
    setLang(lang: AppLang) {
      currentLang = lang === 'en' ? 'en' : 'pt';
      applyLanguage();
    },
    setPage(pageIdx: number) {
      setPage(pageIdx);
    },
    getPage() {
      return currentPage;
    },
    getViewer() {
      return viewer;
    },
    refreshStudioBg() {
      viewer?.rebuildEnv();
    },
    refreshPerfMode() {
      if (!viewer) return;
      const snap = hooks.getActiveEngineSnapshot?.() || viewer.engineSnapshot || null;
      rebuildPowertrainCache(snap);
      viewer.engineSnapshot = snap;
      viewer.config = appState.getChassisConfig();
      populateAllSelects(viewer.config);
      syncTelemetryAndCards();
      viewer.rebuildScene();
      viewer.resize();
      viewer._needsRender = true;
    },
  };
}
