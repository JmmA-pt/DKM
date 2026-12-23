import { engineAudio } from '../audio/engineAudio';
import { bindDynoCanvasHover, drawDynoChart, triggerDynoDrawIn } from '../charts/dynoChart';
import { IceMotor3DViewer } from '../graphics/iceViewer';
import { ICE_I18N } from '../i18n/ice';
import { getRotatingClue } from '../physics/easterEggs';
import {
  areGearRatiosDefault,
  computeGearShiftRpm,
  evaluateAutoShiftDecision,
  formatGearLabel,
  getDefaultGearRatios,
  getGearLoadMultiplier,
  getRevUpLimit,
  getRevUpLoad,
  getIceGearboxBehavior,
  getIceMaxGears,
  getOutputDriveScale,
  resolveClutchForGearbox,
  resolveGearRatios,
} from '../physics/gearboxSim';
import { createGearRatioControls } from './gearRatioControls';
import {
  computeDamperWeightStats,
  computeIceDyno,
  computeIdealDamperKg,
  DEFAULT_BOOST_BY_ADM,
  evaluateIceLimits,
  EXHAUST_JUNCTION_FORMATS,
  FORMAT_CYL_LIMITS,
  FOUR_STROKE_CAMSHAFTS,
  FOUR_STROKE_VALVE_COUNTS,
  FOUR_STROKE_VALVE_TYPES,
  WANKEL_APEX_SEALS,
  WANKEL_PORTING_TYPES,
  WANKEL_PORT_COUNTS,
} from '../physics/icePhysics';
import {
  formatPowerStr,
  formatTorqueStr,
  powerUnitLabel,
  sampleDynoAtRpm,
  torqueUnitLabel,
} from '../physics/units';
import { appState } from '../state/appState';
import type {
  ActiveModeController,
  AppLang,
  BoostControlType,
  EngineSnapshot,
  IceConfig,
  IceEngineSim,
  IceViewMode,
} from '../types/powertrain';
import { bindExplodedAndHoverControls, type ExplodedInspectHandle } from './partInspect';
import { triggerEngineStartPulse, updateRpmRedlineVisual } from './redlineVisual';
import { createTachometerGauge } from './tachometerGauge';
import { evaluateIceStartupStep } from '../physics/engineStartup';

export interface IceController extends ActiveModeController {
  activate(isHybrid: boolean, lang: AppLang): void;
  isHybrid(): boolean;
  getFineTunerData(): {
    peakPowerKw: number;
    peakTorqueNm: number;
    maxRpm: number;
    config: IceConfig;
    hasAlert: boolean;
    viewer: IceMotor3DViewer | null;
  };
  applyPartialConfig(patch: Partial<IceConfig>): void;
  setPage(pageIdx: number): void;
  getPage(): number;
}

const HYBRID_PRESETS: Record<
  string,
  {
    kw: number;
    kwh: number;
    v: string;
    chem: string;
    bArch: string;
    eArch: string;
    inv: string;
    cool: string;
  }
> = {
  'MHEV 48V': { kw: 22, kwh: 1.5, v: '48', chem: 'NMC 811', bArch: 'Traseira Compacta', eArch: 'PMSM Radial', inv: 'MOSFET 48V', cool: 'Ar (Aletas)' },
  'HEV Power-Split': { kw: 88, kwh: 2.0, v: '400', chem: 'NiMH Clássica', bArch: 'Traseira Compacta', eArch: 'PMSM Radial', inv: 'IGBT Silício', cool: 'Glicol (Camisa)' },
  'HEV Paralelo P2': { kw: 95, kwh: 2.8, v: '400', chem: 'NMC 811', bArch: 'T-Pack Central', eArch: 'Axial Flux', inv: 'IGBT Silício', cool: 'Óleo Direto' },
  'PHEV P2+P4': { kw: 165, kwh: 18.5, v: '400', chem: 'NMC 811', bArch: 'Sub-Piso', eArch: 'PMSM Radial', inv: 'SiC Dual 800V', cool: 'Glicol (Camisa)' },
  'EREV Série': { kw: 180, kwh: 32.0, v: '400', chem: 'LFP (LiFePO4)', bArch: 'Sub-Piso', eArch: 'Motor Indução', inv: 'SiC Dual 800V', cool: 'Glicol (Camisa)' },
  'Hypercar MGU-K+H': { kw: 260, kwh: 7.5, v: '800', chem: 'Supercondensador', bArch: 'Estrutural 800V', eArch: 'Axial Flux', inv: 'GaN Alta Freq.', cool: 'Imersão Dielétrica' },
};

export function createIceController(
  onShowLauncher: () => void,
  onStateUpdated?: () => void
): IceController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const btnBackLauncher = byId<HTMLButtonElement>('btn-back-launcher');
  const selectFormato = byId<HTMLSelectElement>('select-formato');
  const selectCilindros = byId<HTMLSelectElement>('select-cilindros');
  const selectAdmissao = byId<HTMLSelectElement>('select-admissao');
  const motorNumCilindros = byId<HTMLElement>('motor-num-cilindros');
  const motor3dSpec = byId<HTMLElement>('motor-3d-spec');

  const inputBore = byId<HTMLInputElement>('input-bore');
  const inputStroke = byId<HTMLInputElement>('input-stroke');
  const inputCr = byId<HTMLInputElement>('input-cr');
  const inputRpm = byId<HTMLInputElement>('input-rpm');
  const selectCombustivel = byId<HTMLSelectElement>('select-combustivel');
  const selectVAngle = byId<HTMLSelectElement>('select-v-angle');
  const selectV8Sound = byId<HTMLSelectElement>('select-v8-sound');
  const selectMaterial = byId<HTMLSelectElement>('select-material');
  const selectPistonMaterial = byId<HTMLSelectElement>('select-piston-material');
  const selectCamshaft = byId<HTMLSelectElement>('select-camshaft');
  const selectValveType = byId<HTMLSelectElement>('select-valve-type');
  const selectValves = byId<HTMLSelectElement>('select-valves');
  const selectFlywheel = byId<HTMLSelectElement>('select-flywheel');
  const selectDamper = byId<HTMLSelectElement>('select-damper');
  const inputDamperWeight = byId<HTMLInputElement>('input-damper-weight');
  const btnDamperIdeal = byId<HTMLButtonElement>('btn-damper-ideal');
  const selectTurboConfig = byId<HTMLSelectElement>('select-turbo-config');
  const selectFuelSystem = byId<HTMLSelectElement>('select-fuel-system');
  const selectIntakeType = byId<HTMLSelectElement>('select-intake-type');
  const selectIntakeMaterial = byId<HTMLSelectElement>('select-intake-material');
  const selectRadiatorType = byId<HTMLSelectElement>('select-radiator-type');
  const selectBoostControl = byId<HTMLSelectElement>('select-boost-control');

  const iceSubsystemsNav = byId<HTMLElement>('ice-subsystems-nav');
  const btnTopEngine = byId<HTMLButtonElement>('btn-top-engine');
  const btnTopGearbox = byId<HTMLButtonElement>('btn-top-gearbox');
  const btnTopExhaust = byId<HTMLButtonElement>('btn-top-exhaust');
  const btnTopElectric = byId<HTMLButtonElement>('btn-top-electric');
  const btnTopAll = byId<HTMLButtonElement>('btn-top-all');
  const popoverGearbox = byId<HTMLElement>('popover-gearbox');
  const popoverExhaust = byId<HTMLElement>('popover-exhaust');
  const popoverElectric = byId<HTMLElement>('popover-electric');
  const btnCloseGearbox = byId<HTMLButtonElement>('btn-close-gearbox');
  const btnCloseExhaust = byId<HTMLButtonElement>('btn-close-exhaust');
  const btnCloseElectric = byId<HTMLButtonElement>('btn-close-electric');
  const btnGbBackEngine = byId<HTMLButtonElement>('btn-gb-back-engine');
  const btnExhBackEngine = byId<HTMLButtonElement>('btn-exh-back-engine');
  const btnElBackEngine = byId<HTMLButtonElement>('btn-el-back-engine');
  const btnElViewBoth = byId<HTMLButtonElement>('btn-el-view-both');
  const btnElViewMotor = byId<HTMLButtonElement>('btn-el-view-motor');
  const btnElViewBattery = byId<HTMLButtonElement>('btn-el-view-battery');

  const selectHybridType = byId<HTMLSelectElement>('select-hybrid-type');
  const selectEmotorArch = byId<HTMLSelectElement>('select-emotor-arch');
  const inputEmotorKw = byId<HTMLInputElement>('input-emotor-kw');
  const selectEmotorWinding = byId<HTMLSelectElement>('select-emotor-winding');
  const selectEmotorCooling = byId<HTMLSelectElement>('select-emotor-cooling');
  const selectInverterType = byId<HTMLSelectElement>('select-inverter-type');
  const selectHvVoltage = byId<HTMLSelectElement>('select-hv-voltage');
  const selectHybridMode = byId<HTMLSelectElement>('select-hybrid-mode');
  const electricSummaryInfo = byId<HTMLElement>('electric-summary-info');
  const selectBatteryArch = byId<HTMLSelectElement>('select-battery-arch');
  const selectBatteryChem = byId<HTMLSelectElement>('select-battery-chem');
  const selectCellFormat = byId<HTMLSelectElement>('select-cell-format');
  const inputBatteryKwh = byId<HTMLInputElement>('input-battery-kwh');
  const selectGearboxType = byId<HTMLSelectElement>('select-gearbox-type');
  const selectGearboxSpeeds = byId<HTMLSelectElement>('select-gearbox-speeds');
  const selectClutchType = byId<HTMLSelectElement>('select-clutch-type');
  const wrapClutchCount = byId<HTMLElement>('wrap-clutch-count');
  const selectClutchCount = byId<HTMLSelectElement>('select-clutch-count');
  const rangeFinalDrive = byId<HTMLInputElement>('range-final-drive');
  const inputFinalDrive = byId<HTMLInputElement>('input-final-drive');
  const gearRatiosSection = byId<HTMLElement>('gear-ratios-section');
  const gearRatiosList = byId<HTMLElement>('gear-ratios-list');
  const gearRatiosWarning = byId<HTMLElement>('gear-ratios-warning');
  const btnGearRatiosReset = byId<HTMLButtonElement>('btn-gear-ratios-reset');
  const gearboxSummaryInfo = byId<HTMLElement>('gearbox-summary-info');
  const selectExhaustType = byId<HTMLSelectElement>('select-exhaust-type');
  const selectExhaustTips = byId<HTMLSelectElement>('select-exhaust-tips');
  const selectExhaustJunction = byId<HTMLSelectElement>('select-exhaust-junction');
  const rangeExhaustDiameter = byId<HTMLInputElement>('range-exhaust-diameter');
  const inputExhaustDiameter = byId<HTMLInputElement>('input-exhaust-diameter');
  const exhaustSoundNote = byId<HTMLElement>('exhaust-sound-note');

  const inputTurboBoost = byId<HTMLInputElement>('input-turbo-boost');
  const inputScBoost = byId<HTMLInputElement>('input-sc-boost');
  const rpmAlertaMsg = byId<HTMLElement>('rpm-alerta-msg');

  const btnEnginePower = byId<HTMLButtonElement>('btn-engine-power');
  const btnEnginePowerLabel = byId<HTMLElement>('btn-engine-power-label');
  const throttleControlWrap = byId<HTMLElement>('throttle-control-wrap');
  const rangeThrottle = byId<HTMLInputElement>('range-throttle');
  const throttlePctValue = byId<HTMLElement>('throttle-pct-value');
  const btnSlowMo = byId<HTMLButtonElement>('btn-slow-mo');
  const btnSlowMoLabel = byId<HTMLElement>('btn-slow-mo-label');
  const btnCutaway = byId<HTMLButtonElement>('btn-3d-cutaway');
  const btnExploded = byId<HTMLButtonElement>('btn-3d-exploded');
  const btnAutoRotate3D = byId<HTMLButtonElement>('btn-3d-autorotate');
  const btnReset3D = byId<HTMLButtonElement>('btn-3d-reset');
  const telemetryRpmPill = byId<HTMLElement>('telemetry-rpm-pill');
  const lblTelRpm = byId<HTMLElement>('lbl-tel-rpm');
  const liveRpmValue = byId<HTMLElement>('live-rpm-value');
  const telemetryGearPill = byId<HTMLElement>('telemetry-gear-pill');
  const btnGearDown = byId<HTMLButtonElement>('btn-gear-down');
  const btnGearUp = byId<HTMLButtonElement>('btn-gear-up');
  const liveGearValue = byId<HTMLElement>('live-gear-value');
  const dynoCanvas = byId<HTMLCanvasElement>('dyno-canvas');
  const dynoPeakBadge = byId<HTMLElement>('dyno-peak-badge');
  const dynoLiveReadout = byId<HTMLElement>('dyno-live-readout');
  const btnUnitToggle = byId<HTMLButtonElement>('btn-unit-toggle');
  const tachGauge = createTachometerGauge(telemetryRpmPill);
  const dashboardMain = byId<HTMLElement>('dashboard-main');
  const widgetDyno = byId<HTMLElement>('widget-dyno');
  const cfgPageTitle = byId<HTMLElement>('cfg-page-title');
  const btnPagePrev = byId<HTMLButtonElement>('btn-page-prev');
  const btnPageNext = byId<HTMLButtonElement>('btn-page-next');
  const dynoEstPowerVal = byId<HTMLElement>('dyno-est-power-val');
  const dynoEstTorqueVal = byId<HTMLElement>('dyno-est-torque-val');
  const dynoEstPowerRpm = byId<HTMLElement>('dyno-est-power-rpm');
  const dynoEstTorqueRpm = byId<HTMLElement>('dyno-est-torque-rpm');
  const sumArchVal = byId<HTMLElement>('sum-arch-val');
  const sumArchSub = byId<HTMLElement>('sum-arch-sub');
  const sumDispVal = byId<HTMLElement>('sum-disp-val');
  const sumGeoSub = byId<HTMLElement>('sum-geo-sub');
  const sumAdmVal = byId<HTMLElement>('sum-adm-val');
  const sumAdmSub = byId<HTMLElement>('sum-adm-sub');
  const sumBuildVal = byId<HTMLElement>('sum-build-val');
  const sumBuildSub = byId<HTMLElement>('sum-build-sub');
  const dynoLegendPower = byId<HTMLElement>('dyno-legend-power');
  const dynoLegendTorque = byId<HTMLElement>('dyno-legend-torque');
  const dynoLegendIce = byId<HTMLElement>('dyno-legend-ice');
  const cylPhaseHud = byId<HTMLElement>('cyl-phase-hud');
  const cylPhasePills = byId<HTMLElement>('cyl-phase-pills');
  let cylPhasePillNodes: HTMLElement[] = [];
  let cylPhaseLastSignature = '';

  let hybridEnabled = true;
  let savedDualExhaustJunction = 'X-Pipe';
  let saved4tCamshaft = 'DOHC';
  let saved4tValveType = 'Molas';
  let saved4tNumValves = '4';
  let savedWankelPorting = 'Side Port';
  let savedWankelApexSeals = 'Aço 2mm OEM';
  let savedWankelPorts = '4';
  let savedGasFuelSystem = 'Injeção';
  let viewMode: IceViewMode = 'engine';
  let activeTopPopover: 'gearbox' | 'exhaust' | 'electric' | null = null;
  let currentPageIdx = 0;
  let currentLang: AppLang = 'pt';
  let lastParams: IceConfig | null = null;
  let shiftCutUntil = 0;
  let lastManualShiftAt = 0;
  let lastAutoShiftAt = 0;
  let customGearRatios: number[] = getDefaultGearRatios(6, false);
  let savedDiscreteRatios: number[] = [...customGearRatios];
  let hasCustomGearRatios = false;
  let lastGearCountForRatios = 6;
  let savedManualClutch = 'Monodisco Orgânica';
  let starterStartAt = 0;

  const engineSim: IceEngineSim = {
    on: false,
    throttlePct: 0,
    spaceHeld: false,
    preSpaceThrottlePct: 0,
    currentRpm: 0,
    idleRpm: 950,
    maxRpm: 6500,
    inertiaFactor: 1.0,
    rotInertia: 0.15,
    slowMo: 1,
    currentGear: 1,
    maxGears: 6,
    shiftFlashUntil: 0,
    unitMode: 'metric',
    dynoPoints: [],
    peakPowerKw: 146,
    peakPowerRpm: 6800,
    peakTorqueNm: 212,
    peakTorqueRpm: 5100,
    icePeakPowerKw: 146,
    icePeakTorqueNm: 212,
    evPeakPowerKw: 165,
    hoverRpm: null,
  };

  const dynoChartOpts = {
    showHybridBand: () => hybridEnabled,
    zeroStartsAtZero: true,
    sidePadding: 40,
  };

  const redrawDyno = () => drawDynoChart(dynoCanvas, engineSim, dynoChartOpts);

  const fmtP = (kw: number) => formatPowerStr(kw, engineSim.unitMode);
  const fmtT = (nm: number) => formatTorqueStr(nm, engineSim.unitMode);

  function setThrottlePercent(rawPct: number | string) {
    const clamped = engineSim.on
      ? Math.max(0, Math.min(100, Math.round(Number(rawPct) || 0)))
      : 0;
    engineSim.throttlePct = clamped;
    if (rangeThrottle) {
      rangeThrottle.value = String(clamped);
      rangeThrottle.style.setProperty('--thr-pct', `${clamped}%`);
      rangeThrottle.style.background =
        clamped > 0
          ? `linear-gradient(90deg, #fca5a5 0%, #ef4444 ${Math.max(12, clamped * 0.55)}%, #dc2626 ${clamped}%, rgba(255, 255, 255, 0.12) ${clamped}%, rgba(255, 255, 255, 0.12) 100%)`
          : 'rgba(255, 255, 255, 0.12)';
    }
    if (throttlePctValue) throttlePctValue.textContent = `${clamped}%`;
    if (throttleControlWrap) {
      throttleControlWrap.classList.toggle('ativo', engineSim.on && clamped > 0);
    }
  }

  function readEnginePayload(): IceConfig {
    const rawBore = parseFloat(inputBore?.value ?? '86');
    const rawStroke = parseFloat(inputStroke?.value ?? '86');
    const rawCr = parseFloat(inputCr?.value ?? '10');
    const rawRpm = parseInt(inputRpm?.value ?? '6500', 10);
    const rawTurbo = inputTurboBoost ? parseFloat(inputTurboBoost.value) : 0;
    const rawSc = inputScBoost ? parseFloat(inputScBoost.value) : 0;
    const rawDamperWeight = inputDamperWeight ? parseFloat(inputDamperWeight.value) : 3.2;
    const adm = selectAdmissao?.value || 'Atmosférico';
    const hasMultiTurbo = adm === 'Biturbo' || adm === 'Quad Turbo';
    const isTwincharge = adm === 'Twincharge';
    const hasBoostLayout = hasMultiTurbo || isTwincharge;
    const fmtVal = selectFormato?.value || 'I';

    return {
      bore: Number.isFinite(rawBore) && rawBore > 0 ? Math.max(10.0, Math.min(1000.0, rawBore)) : 86.0,
      stroke: Number.isFinite(rawStroke) && rawStroke > 0 ? Math.max(10.0, Math.min(1000.0, rawStroke)) : 86.0,
      compression_ratio: Number.isFinite(rawCr) && rawCr > 0 ? Math.max(2.0, Math.min(200.0, rawCr)) : 10.0,
      max_rpm: Number.isFinite(rawRpm) && rawRpm > 0 ? Math.max(1000, Math.min(100000, rawRpm)) : 6500,
      combustivel: selectCombustivel?.value || 'Gasolina 95',
      ciclo: '4T',
      cilindros: parseInt(selectCilindros?.value ?? '4', 10) || 4,
      admissao: adm,
      turbo_config:
        isTwincharge && selectTurboConfig?.value === 'Compound'
          ? 'Compound'
          : hasBoostLayout && selectTurboConfig?.value === 'Sequencial'
            ? 'Sequencial'
            : 'Paralelo',
      boost_control:
        (selectBoostControl?.value as BoostControlType) ||
        (adm === 'Supercompressor' ? 'bypass_sc' : 'blow_off'),
      fuel_system:
        selectCombustivel &&
        (selectCombustivel.value === 'Diesel' || selectCombustivel.value === 'Biodiesel')
          ? 'Injeção'
          : selectFuelSystem?.value === 'Carburador'
            ? 'Carburador'
            : 'Injeção',
      intake_type: selectIntakeType ? selectIntakeType.value : 'Plenum OEM',
      intake_material: selectIntakeMaterial ? selectIntakeMaterial.value : 'Plástico ABS',
      radiator_type: selectRadiatorType ? selectRadiatorType.value : 'OEM Alumínio',
      flywheel: selectFlywheel ? selectFlywheel.value : 'Monomassa Aço',
      damper: selectDamper ? selectDamper.value : 'Elastómero OEM',
      damper_weight:
        Number.isFinite(rawDamperWeight) && rawDamperWeight > 0
          ? Math.max(0.1, Math.min(2000.0, rawDamperWeight))
          : 3.2,
      gearbox_type: selectGearboxType ? selectGearboxType.value : 'Manual',
      gearbox_speeds: selectGearboxSpeeds ? parseInt(selectGearboxSpeeds.value, 10) || 6 : 6,
      gear_ratios: [...customGearRatios],
      clutch_type: selectClutchType ? selectClutchType.value : 'Monodisco Orgânica',
      clutch_count: selectClutchCount
        ? Math.max(3, Math.min(6, parseInt(selectClutchCount.value, 10) || 3))
        : 3,
      final_drive: inputFinalDrive
        ? Math.max(2.0, Math.min(5.0, Math.round((parseFloat(inputFinalDrive.value) || 3.73) * 100) / 100))
        : 3.73,
      exhaust_type: selectExhaustType ? selectExhaustType.value : 'OEM Catalisador',
      exhaust_tips: selectExhaustTips ? selectExhaustTips.value : 'Simples',
      exhaust_junction:
        EXHAUST_JUNCTION_FORMATS.includes(fmtVal) && selectExhaustJunction
          ? selectExhaustJunction.value
          : 'Sem União',
      exhaust_diameter: inputExhaustDiameter
        ? Math.max(35, Math.min(140, parseFloat(inputExhaustDiameter.value) || 63))
        : 63,
      formato: fmtVal,
      v_angle: selectVAngle ? selectVAngle.value : '60',
      v8_sound: (selectV8Sound ? selectV8Sound.value : 'Europeu') as 'Europeu' | 'Americano',
      material: selectMaterial ? selectMaterial.value : 'Alumínio',
      piston_material: selectPistonMaterial ? selectPistonMaterial.value : 'Alumínio',
      camshaft: selectCamshaft ? selectCamshaft.value : 'DOHC',
      valve_type: selectValveType ? selectValveType.value : 'Molas',
      num_valvulas: selectValves ? parseInt(selectValves.value, 10) : 4,
      turbo_bar:
        inputTurboBoost && !inputTurboBoost.disabled && Number.isFinite(rawTurbo)
          ? Math.max(0, Math.min(100.0, rawTurbo))
          : 0.0,
      sc_bar:
        inputScBoost && !inputScBoost.disabled && Number.isFinite(rawSc)
          ? Math.max(0, Math.min(100.0, rawSc))
          : 0.0,
      hybrid_type: selectHybridType ? selectHybridType.value : 'PHEV P2+P4',
      emotor_arch: selectEmotorArch ? selectEmotorArch.value : 'PMSM Radial',
      emotor_kw: inputEmotorKw
        ? Math.max(5, Math.min(600, parseFloat(inputEmotorKw.value) || 165))
        : 165,
      emotor_winding: selectEmotorWinding ? selectEmotorWinding.value : 'Hairpin Cobre',
      emotor_cooling: selectEmotorCooling ? selectEmotorCooling.value : 'Glicol (Camisa)',
      inverter_type: selectInverterType ? selectInverterType.value : 'SiC Dual 800V',
      hv_voltage: selectHvVoltage ? parseInt(selectHvVoltage.value, 10) || 400 : 400,
      battery_arch: selectBatteryArch ? selectBatteryArch.value : 'Sub-Piso',
      battery_chem: selectBatteryChem ? selectBatteryChem.value : 'NMC 811',
      cell_format: selectCellFormat ? selectCellFormat.value : 'Prismática',
      battery_kwh: inputBatteryKwh
        ? Math.max(0.5, Math.min(60, parseFloat(inputBatteryKwh.value) || 18.5))
        : 18.5,
      hybrid_mode: selectHybridMode ? selectHybridMode.value : 'Equilibrado',
      hybrid_enabled: hybridEnabled,
    };
  }

  function syncGearboxTelemetry(now = performance.now()) {
    const p = lastParams || readEnginePayload();
    const isEcvt = p.gearbox_type === 'E-CVT';
    engineSim.maxGears = getIceMaxGears(p.gearbox_type, p.gearbox_speeds);
    if (engineSim.currentGear > engineSim.maxGears) {
      engineSim.currentGear = engineSim.maxGears;
    }
    if (liveGearValue) {
      liveGearValue.textContent = formatGearLabel(
        engineSim.currentGear,
        engineSim.maxGears,
        isEcvt
      );
      liveGearValue.classList.toggle('is-neutral', engineSim.currentGear === 0);
      liveGearValue.classList.toggle('gear-shifting', now < engineSim.shiftFlashUntil);
    }
    if (btnGearDown) btnGearDown.disabled = engineSim.currentGear <= 0;
    if (btnGearUp) btnGearUp.disabled = engineSim.currentGear >= engineSim.maxGears;
  }

  function shiftGear(delta: number, isManual = true) {
    const p = lastParams || readEnginePayload();
    const behavior = getIceGearboxBehavior(
      p.gearbox_type,
      p.clutch_type,
      p.final_drive,
      p.clutch_count
    );
    engineSim.maxGears = getIceMaxGears(p.gearbox_type, p.gearbox_speeds);
    const prevGear = engineSim.currentGear;
    const nextGear = Math.max(0, Math.min(engineSim.maxGears, prevGear + delta));
    if (nextGear === prevGear) return;

    const nowMs = performance.now();
    if (isManual) lastManualShiftAt = nowMs;
    else lastAutoShiftAt = nowMs;

    if (engineSim.on || engineSim.currentRpm > 20) {
      engineSim.currentRpm = computeGearShiftRpm({
        currentRpm: engineSim.currentRpm,
        idleRpm: engineSim.idleRpm,
        maxRpm: engineSim.maxRpm,
        prevGear,
        nextGear,
        maxGears: engineSim.maxGears,
        isEv: false,
        revMatchStrength: behavior.revMatchStrength,
        customRatios: customGearRatios,
      });
      if (engineSim.on && behavior.shiftCutMs > 0) {
        shiftCutUntil = nowMs + behavior.shiftCutMs;
      }
      engineAudio.unlock();
      engineAudio.playGearShift(nextGear > prevGear, behavior.shiftStyle);
      if (
        nextGear !== prevGear &&
        nextGear >= 1 &&
        engineSim.on &&
        (nextGear < prevGear || engineSim.throttlePct >= 25 || engineSim.currentRpm > engineSim.maxRpm * 0.5)
      ) {
        engineAudio.triggerBoostShiftRelease(p, engineSim);
      }
    }
    engineSim.currentGear = nextGear;
    engineSim.shiftFlashUntil = nowMs + 180;
    syncGearboxTelemetry(nowMs);
  }

  function tickSimulation(dt: number, now: number) {
    const pNow = lastParams || readEnginePayload();
    const gbBehavior = getIceGearboxBehavior(
      pNow.gearbox_type,
      pNow.clutch_type,
      pNow.final_drive,
      pNow.clutch_count
    );
    const gearLoad = getGearLoadMultiplier(
      engineSim.currentGear,
      engineSim.maxGears,
      false,
      gbBehavior,
      customGearRatios
    );
    const inertiaMult = Math.max(0.28, Math.min(20.0, (engineSim.inertiaFactor || 1.0) * gearLoad));
    const invInertia = 1.0 / inertiaMult;
    if (!engineSim.on) {
      starterStartAt = 0;
      shiftCutUntil = 0;
      if (engineSim.throttlePct !== 0 || engineSim.spaceHeld) {
        engineSim.spaceHeld = false;
        engineSim.preSpaceThrottlePct = 0;
        setThrottlePercent(0);
      }
      const offDrop =
        engineSim.currentRpm * Math.min(1, dt * 1.85 * invInertia) + dt * 190 * invInertia;
      engineSim.currentRpm = Math.max(0, engineSim.currentRpm - offDrop);
      if (engineSim.currentRpm < 15) engineSim.currentRpm = 0;
    } else {
      const rawThr = Math.max(0, Math.min(1, (engineSim.throttlePct || 0) / 100));
      const inShiftCut = now < shiftCutUntil;
      const thr = inShiftCut
        ? gbBehavior.shiftStyle === 'auto'
          ? rawThr * 0.35
          : 0.0
        : rawThr;
      const maxR = Math.max(1500, engineSim.maxRpm || 6500);
      const idle = Math.min(maxR - 200, Math.max(600, engineSim.idleRpm || 950));
      const idleJitter = idle + Math.sin(now * 0.008) * 18;
      if (thr <= 0.005) {
        if (starterStartAt > 0) {
          const startStep = evaluateIceStartupStep(Math.max(0, now - starterStartAt), {
            idleRpm: idle,
            maxRpm: maxR,
            cylinders: pNow.cilindros,
            isDiesel: pNow.combustivel === 'Diesel' || pNow.combustivel === 'Biodiesel',
            isWankel: pNow.formato === 'WANKEL',
          });
          if (startStep.active) {
            const blend = Math.min(1, dt * (startStep.phase === 'crank' ? 28 : 16));
            engineSim.currentRpm += (startStep.rpm - engineSim.currentRpm) * blend;
          } else {
            starterStartAt = 0;
          }
        }
        if (starterStartAt <= 0) {
          if (engineSim.currentRpm > idle + 25) {
            const coastDrop =
              (engineSim.currentRpm - idleJitter) * Math.min(1, dt * 1.55 * invInertia) +
              dt * 220 * invInertia;
            engineSim.currentRpm = Math.max(idleJitter, engineSim.currentRpm - coastDrop);
          } else {
            engineSim.currentRpm +=
              (idleJitter - engineSim.currentRpm) * Math.min(1, dt * 2.8 * invInertia);
          }
        }
      } else {
        starterStartAt = 0;
        const rpmSpan = maxR - idle;
        const rpmFrac = Math.max(0, (engineSim.currentRpm - idle) / Math.max(1, rpmSpan));
        const converterFlare =
          engineSim.currentGear >= 1 && rpmFrac < 0.55
            ? gbBehavior.torqueConverterSlip * thr * (1.0 - rpmFrac / 0.55)
            : 0;
        const targetRpm = gbBehavior.isContinuous && engineSim.currentGear >= 1
          ? idle + rpmSpan * (0.34 + 0.58 * Math.pow(thr, 0.72))
          : Math.min(maxR, idle + rpmSpan * Math.pow(thr, 0.85) + converterFlare * 420);
        if (engineSim.currentRpm < targetRpm) {
          const inst = sampleDynoAtRpm(
            engineSim.dynoPoints,
            Math.max(engineSim.currentRpm, idle),
            true
          );
          const inNeutral = engineSim.currentGear <= 0;
          const rotJ = Math.max(inNeutral ? 0.01 : 0.04, (engineSim.rotInertia || 0.15 * inertiaMult) * getRevUpLoad(engineSim.currentGear, gearLoad));
          const rawDrive =
            ((inst.torqueNm * 2.15 + inst.powerKw * 3.35) / rotJ) * (1.0 + converterFlare * 0.85);
          const thrGain = 0.18 + 0.82 * thr;
          const climbRate =
            Math.max(65, Math.min(getRevUpLimit(engineSim.currentGear, maxR, Math.max(22000, maxR * 0.65)), rawDrive)) * thrGain;
          const gap = targetRpm - engineSim.currentRpm;
          const rawStep = Math.min(gap, climbRate * dt);
          const step = thr >= 0.98 ? rawStep : Math.min(rawStep, gap * Math.min(1, dt * (inNeutral ? 25 : 11.0)));
          engineSim.currentRpm += step;
        } else if (engineSim.currentRpm > targetRpm) {
          const decelDrop =
            (engineSim.currentRpm - targetRpm) * Math.min(1, dt * 1.35 * invInertia) +
            dt * 180 * invInertia;
          engineSim.currentRpm = Math.max(targetRpm, engineSim.currentRpm - decelDrop);
        }
        if (thr >= 0.98 && engineSim.currentRpm >= maxR * 0.985) {
          engineSim.currentRpm = maxR * (0.975 + 0.025 * Math.sin(now * 0.045));
        }

        // Auto-shift logic for DCT / Multi-Embraiagem / Automática / AMT (manual Q/E stays respected for 1.25s)
        if (!inShiftCut) {
          const autoDelta = evaluateAutoShiftDecision({
            currentRpm: engineSim.currentRpm,
            idleRpm: idle,
            maxRpm: maxR,
            currentGear: engineSim.currentGear,
            maxGears: engineSim.maxGears,
            throttleFrac: rawThr,
            autoShiftMode: gbBehavior.autoShiftMode,
            msSinceLastManualShift: now - lastManualShiftAt,
            msSinceLastAutoShift: now - lastAutoShiftAt,
            customRatios: customGearRatios,
            isEv: false,
            revMatchStrength: gbBehavior.revMatchStrength,
          });
          if (autoDelta !== 0) {
            shiftGear(autoDelta, false);
          }
        }
      }
    }

    syncGearboxTelemetry(now);

    if (liveRpmValue) {
      const rpmTxt = `${Math.round(engineSim.currentRpm)} RPM`;
      if (liveRpmValue.textContent !== rpmTxt) liveRpmValue.textContent = rpmTxt;
    }
    updateRpmRedlineVisual(
      telemetryRpmPill,
      liveRpmValue,
      lblTelRpm,
      engineSim.on,
      engineSim.currentRpm,
      engineSim.maxRpm
    );
    tachGauge.update(engineSim.currentRpm, engineSim.maxRpm, engineSim.on);

    const dynoVisible = currentPageIdx === 2 || currentPageIdx === 3;
    if (dynoVisible && dynoLiveReadout) {
      const lt = ICE_I18N[currentLang];
      let nextReadout = '';
      let nextTitle = '';
      if (!engineSim.on && engineSim.currentRpm < 20) {
        if (engineSim.hoverRpm !== null) {
          const hs = sampleDynoAtRpm(engineSim.dynoPoints, engineSim.hoverRpm, true);
          nextReadout = `${lt.cursorPrefix}: ${Math.round(engineSim.hoverRpm)} RPM · ${fmtP(hs.powerKw)} · ${fmtT(hs.torqueNm)}`;
        } else {
          nextReadout = lt.engineOff;
          const dClue = getRotatingClue(5);
          nextTitle = dClue ? `“${currentLang === 'en' ? dClue.clueEn : dClue.cluePt}”` : '';
        }
      } else {
        const refRpm = engineSim.hoverRpm !== null ? engineSim.hoverRpm : engineSim.currentRpm;
        const s = sampleDynoAtRpm(engineSim.dynoPoints, refRpm, true);
        nextReadout = `${Math.round(refRpm)} RPM · ${fmtP(s.powerKw)} · ${fmtT(s.torqueNm)}`;
      }
      if (dynoLiveReadout.textContent !== nextReadout) dynoLiveReadout.textContent = nextReadout;
      if (dynoLiveReadout.title !== nextTitle) dynoLiveReadout.title = nextTitle;
    }

    if (dynoVisible && (engineSim.currentRpm > 5 || engineSim.on)) {
      const rpmThresh = Math.max(appState.isPerfEnabled() ? 8 : 3, engineSim.maxRpm * 0.0025);
      if (Math.abs(engineSim.currentRpm - (motor3D?._lastDynoRpm ?? -999)) > rpmThresh) {
        if (motor3D) motor3D._lastDynoRpm = engineSim.currentRpm;
        redrawDyno();
      }
    }

    syncCylinderPhaseHud();

    engineAudio.updateIce(lastParams || readEnginePayload(), engineSim, hybridEnabled);
  }

  function syncCylinderPhaseHud() {
    if (!cylPhaseHud || !cylPhasePills || !motor3D) return;
    const showHud = viewMode === 'engine' || viewMode === 'all';
    const nextDisp = showHud ? 'flex' : 'none';
    if (cylPhaseHud.style.display !== nextDisp) cylPhaseHud.style.display = nextDisp;
    if (!showHud) return;

    const states = motor3D.getUnitPhaseStates();
    const sig = states.map((s) => s.label).join(',');
    if (sig !== cylPhaseLastSignature) {
      cylPhaseLastSignature = sig;
      cylPhasePills.innerHTML = states
        .map((s) => `<span class="cyl-pill phase-${s.phase}">${s.label}</span>`)
        .join('');
      cylPhasePillNodes = Array.from(cylPhasePills.children) as HTMLElement[];
    }
    for (let i = 0; i < states.length; i++) {
      const node = cylPhasePillNodes[i];
      if (!node) continue;
      const cls = `cyl-pill phase-${states[i].phase}`;
      if (node.className !== cls) node.className = cls;
    }
  }

  const motorCanvas = byId<HTMLCanvasElement>('motor-3d-canvas');
  const motor3D = motorCanvas
    ? new IceMotor3DViewer(motorCanvas, {
        isActiveMode: () =>
          appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid',
        isOn: () => engineSim.on,
        getCurrentRpm: () => engineSim.currentRpm,
        getMaxRpm: () => engineSim.maxRpm,
        getIdleRpm: () => engineSim.idleRpm,
        getThrottlePct: () => engineSim.throttlePct,
        getSlowMo: () => engineSim.slowMo,
        getCurrentGear: () => engineSim.currentGear,
        getOutputDriveScale: () => {
          const p = lastParams || readEnginePayload();
          const b = getIceGearboxBehavior(
            p.gearbox_type,
            p.clutch_type,
            p.final_drive,
            p.clutch_count
          );
          const cvtFrac = b.isContinuous
            ? Math.max(0, engineSim.currentRpm / Math.max(1, engineSim.maxRpm))
            : 0;
          return getOutputDriveScale(
            engineSim.currentGear,
            engineSim.maxGears,
            false,
            b.finalDriveLoadFactor,
            cvtFrac,
            customGearRatios
          );
        },
        onTick: tickSimulation,
      })
    : null;

  bindDynoCanvasHover(dynoCanvas, engineSim, dynoChartOpts);

  function syncUnitDisplays() {
    const pStr = fmtP(engineSim.peakPowerKw);
    const tStr = fmtT(engineSim.peakTorqueNm);
    if (btnUnitToggle) {
      const isImp = engineSim.unitMode === 'imperial';
      btnUnitToggle.textContent = isImp ? 'hp / lb-ft' : 'kW / Nm';
      btnUnitToggle.classList.toggle('ativo', isImp);
      btnUnitToggle.setAttribute('aria-pressed', isImp ? 'true' : 'false');
    }
    if (dynoEstPowerVal) dynoEstPowerVal.textContent = pStr;
    if (dynoEstTorqueVal) dynoEstTorqueVal.textContent = tStr;
    const t = ICE_I18N[currentLang];
    if (dynoEstPowerRpm) {
      dynoEstPowerRpm.textContent = hybridEnabled
        ? `@ ${engineSim.peakPowerRpm} RPM · ${t.iceWord} ${fmtP(engineSim.icePeakPowerKw)} + ${t.evWord} ${fmtP(engineSim.evPeakPowerKw)}`
        : `@ ${engineSim.peakPowerRpm} RPM`;
    }
    if (dynoEstTorqueRpm) {
      dynoEstTorqueRpm.textContent = hybridEnabled
        ? `@ ${engineSim.peakTorqueRpm} RPM · ${t.iceWord} ${fmtT(engineSim.icePeakTorqueNm)}`
        : `@ ${engineSim.peakTorqueRpm} RPM`;
    }
    if (dynoPeakBadge) dynoPeakBadge.textContent = `${pStr} · ${tStr}`;
    if (dynoLegendPower) {
      dynoLegendPower.textContent = hybridEnabled
        ? `${t.powerWord} ${t.totalWord} (${powerUnitLabel(engineSim.unitMode)})`
        : `${t.powerWord} (${powerUnitLabel(engineSim.unitMode)})`;
    }
    if (dynoLegendTorque) {
      dynoLegendTorque.textContent = hybridEnabled
        ? `${t.torqueWord} ${t.totalWord} (${torqueUnitLabel(engineSim.unitMode)})`
        : `${t.torqueWord} (${torqueUnitLabel(engineSim.unitMode)})`;
    }
    if (dynoLegendIce?.parentElement) {
      dynoLegendIce.parentElement.style.display = hybridEnabled ? 'inline-flex' : 'none';
    }
    if (dynoLiveReadout) {
      if (!engineSim.on && engineSim.currentRpm < 20) {
        if (engineSim.hoverRpm !== null) {
          const s = sampleDynoAtRpm(engineSim.dynoPoints, engineSim.hoverRpm, true);
          dynoLiveReadout.textContent = `${t.cursorPrefix}: ${Math.round(engineSim.hoverRpm)} RPM · ${fmtP(s.powerKw)} · ${fmtT(s.torqueNm)}`;
        } else {
          dynoLiveReadout.textContent = t.engineOff;
        }
      } else {
        const refRpm = engineSim.hoverRpm !== null ? engineSim.hoverRpm : engineSim.currentRpm;
        const s = sampleDynoAtRpm(engineSim.dynoPoints, refRpm, true);
        dynoLiveReadout.textContent = `${Math.round(refRpm)} RPM · ${fmtP(s.powerKw)} · ${fmtT(s.torqueNm)}`;
      }
    }
    tachGauge.update(engineSim.currentRpm, engineSim.maxRpm, engineSim.on);
    redrawDyno();
  }

  function setFieldVisible(el: HTMLElement | null, visible: boolean) {
    const grp = el?.closest('.campo-grupo') as HTMLElement | null;
    if (grp) grp.hidden = !visible;
  }

  function syncCycleAndValvetrainUI() {
    const t = ICE_I18N[currentLang];
    const fmt = selectFormato && FORMAT_CYL_LIMITS[selectFormato.value] ? selectFormato.value : 'I';
    const isWankel = fmt === 'WANKEL';

    const has4tCams = selectCamshaft
      ? FOUR_STROKE_CAMSHAFTS.includes(selectCamshaft.value)
      : false;
    const has4tValves = selectValveType
      ? FOUR_STROKE_VALVE_TYPES.includes(selectValveType.value)
      : false;
    const hasWankelCams = selectCamshaft
      ? WANKEL_PORTING_TYPES.includes(selectCamshaft.value)
      : false;
    const hasWankelSeals = selectValveType
      ? WANKEL_APEX_SEALS.includes(selectValveType.value)
      : false;

    if (!isWankel && has4tCams && has4tValves) {
      if (selectCamshaft) saved4tCamshaft = selectCamshaft.value || 'DOHC';
      if (selectValveType) saved4tValveType = selectValveType.value || 'Molas';
      if (selectValves && ['2', '4'].includes(selectValves.value)) {
        saved4tNumValves = selectValves.value;
      }
    } else if (isWankel && hasWankelCams && hasWankelSeals) {
      if (selectCamshaft) savedWankelPorting = selectCamshaft.value || 'Side Port';
      if (selectValveType) savedWankelApexSeals = selectValveType.value || 'Aço 2mm OEM';
      if (selectValves && ['4', '6'].includes(selectValves.value)) {
        savedWankelPorts = selectValves.value;
      }
    }

    const setSelectOpts = (
      sel: HTMLSelectElement | null,
      values: string[],
      dict: Record<string, string>,
      fallback: string
    ) => {
      if (!sel) return;
      const curKeys = Array.from(sel.options).map((o) => o.value);
      const needsRebuild =
        curKeys.length !== values.length || values.some((v, idx) => curKeys[idx] !== v);
      if (needsRebuild) {
        sel.innerHTML = values.map((v) => `<option value="${v}">${dict[v] || v}</option>`).join('');
      } else {
        Array.from(sel.options).forEach((o) => {
          o.textContent = dict[o.value] || o.value;
        });
      }
      sel.value = values.includes(fallback) ? fallback : values[0];
      sel.disabled = false;
    };

    const lblCam = byId('lbl-camshaft');
    const lblValType = byId('lbl-valve-type');
    const lblValCnt = byId('lbl-valves');

    if (isWankel) {
      if (lblCam) lblCam.textContent = t.lblWankelPorting;
      if (lblValType) lblValType.textContent = t.lblWankelApexSeals;
      if (lblValCnt) lblValCnt.textContent = t.lblWankelPorts;

      setSelectOpts(
        selectCamshaft,
        WANKEL_PORTING_TYPES,
        t.wankelPortingOpts as Record<string, string>,
        savedWankelPorting
      );
      setSelectOpts(
        selectValveType,
        WANKEL_APEX_SEALS,
        t.wankelSealOpts as Record<string, string>,
        savedWankelApexSeals
      );
      setSelectOpts(
        selectValves,
        WANKEL_PORT_COUNTS.map(String),
        t.wankelPortsOpts as Record<string, string>,
        savedWankelPorts
      );
      if (selectCamshaft) selectCamshaft.title = t.wankelNoCamTitle;
      if (selectValveType) selectValveType.title = t.wankelNoCamTitle;
      if (selectValves) selectValves.title = t.wankelNoCamTitle;
    } else {
      if (lblCam) lblCam.textContent = t.lblCamshaft;
      if (lblValType) lblValType.textContent = t.lblValveType;
      if (lblValCnt) lblValCnt.textContent = t.lblValves;

      setSelectOpts(
        selectCamshaft,
        FOUR_STROKE_CAMSHAFTS,
        t.camOpts as Record<string, string>,
        saved4tCamshaft
      );
      setSelectOpts(
        selectValveType,
        FOUR_STROKE_VALVE_TYPES,
        t.vTypeOpts as Record<string, string>,
        saved4tValveType
      );
      setSelectOpts(
        selectValves,
        FOUR_STROKE_VALVE_COUNTS.map(String),
        t.valvesOpts as Record<string, string>,
        saved4tNumValves
      );
      if (selectCamshaft) selectCamshaft.title = '';
      if (selectValveType) selectValveType.title = '';
      if (selectValves) selectValves.title = '';
    }
  }

  function syncCylinderOptionsForFormat() {
    if (!selectFormato || !selectCilindros) return;
    const fmt = FORMAT_CYL_LIMITS[selectFormato.value] ? selectFormato.value : 'I';
    const allowed = FORMAT_CYL_LIMITS[fmt];
    const cur = parseInt(selectCilindros.value, 10) || 4;
    const chosen = allowed.includes(cur)
      ? cur
      : allowed.reduce(
          (best, cand) => (Math.abs(cand - cur) < Math.abs(best - cur) ? cand : best),
          allowed[0]
        );
    const t = ICE_I18N[currentLang];
    const isWankel = fmt === 'WANKEL';
    const unitTxt = isWankel ? t.rotorUnit : t.cylUnit;
    selectCilindros.innerHTML = allowed
      .map((c) => `<option value="${c}">${c} ${unitTxt}</option>`)
      .join('');
    selectCilindros.value = String(chosen);

    const lblCyl = byId('lbl-cilindros');
    if (lblCyl) lblCyl.textContent = isWankel ? t.lblRotors : t.lblCilindros;
    const lblTelCyl = byId('lbl-tel-cyl');
    if (lblTelCyl) lblTelCyl.textContent = isWankel ? t.telRotors : t.telCyl;
    const lblPisMat = byId('lbl-piston-material');
    if (lblPisMat) lblPisMat.textContent = isWankel ? t.lblRotorMaterial : t.lblPistonMaterial;

    const vAngleEnabled = fmt === 'V' || fmt === 'W';
    if (selectVAngle) {
      selectVAngle.disabled = !vAngleEnabled;
      selectVAngle.setAttribute('aria-disabled', vAngleEnabled ? 'false' : 'true');
      selectVAngle.title = vAngleEnabled
        ? ''
        : currentLang === 'en'
          ? 'Only available for V and W formats'
          : 'Disponível apenas para formatos V e W';
      if (!vAngleEnabled && document.activeElement === selectVAngle) {
        selectVAngle.blur();
      }
    }
    const lblVAngle = byId('lbl-v-angle');
    if (lblVAngle) lblVAngle.style.opacity = vAngleEnabled ? '' : '0.5';
    setFieldVisible(selectVAngle, vAngleEnabled);

    syncV8SoundUI();
    syncCycleAndValvetrainUI();
  }

  function syncV8SoundUI() {
    const fmt = selectFormato ? selectFormato.value : 'I';
    const cylCount = selectCilindros ? parseInt(selectCilindros.value, 10) : 4;
    const v8SoundEnabled = fmt === 'V' && cylCount === 8;
    if (selectV8Sound) {
      selectV8Sound.disabled = !v8SoundEnabled;
      selectV8Sound.setAttribute('aria-disabled', v8SoundEnabled ? 'false' : 'true');
      selectV8Sound.title = v8SoundEnabled
        ? ''
        : currentLang === 'en'
          ? 'Only available for V8 engines'
          : 'Disponível apenas para motores V8';
      if (!v8SoundEnabled && document.activeElement === selectV8Sound) {
        selectV8Sound.blur();
      }
    }
    const lblV8Sound = byId('lbl-v8-sound');
    if (lblV8Sound) lblV8Sound.style.opacity = v8SoundEnabled ? '' : '0.5';
    setFieldVisible(selectV8Sound, v8SoundEnabled);
  }

  function syncBoostControls(resetToDefaults = false) {
    if (!selectAdmissao) return;
    const adm = selectAdmissao.value || 'Atmosférico';
    const hasTurbo = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(adm);
    const hasMultiTurbo = adm === 'Biturbo' || adm === 'Quad Turbo';
    const isTwincharge = adm === 'Twincharge';
    const hasBoostLayout = hasMultiTurbo || isTwincharge;
    const hasSc = ['Supercompressor', 'Twincharge'].includes(adm);
    const defs = DEFAULT_BOOST_BY_ADM[adm] || DEFAULT_BOOST_BY_ADM.Atmosférico;
    const t = ICE_I18N[currentLang];
    if (selectTurboConfig) {
      const compOpt = Array.from(selectTurboConfig.options).find((o) => o.value === 'Compound');
      if (compOpt) {
        compOpt.hidden = !isTwincharge;
        compOpt.disabled = !isTwincharge;
      }
      if (!isTwincharge && selectTurboConfig.value === 'Compound') {
        selectTurboConfig.value = 'Paralelo';
      }
      selectTurboConfig.disabled = !hasBoostLayout;
    }
    setFieldVisible(selectTurboConfig, hasBoostLayout);
    const lblTurboCfg = byId('lbl-turbo-config');
    if (lblTurboCfg) {
      lblTurboCfg.textContent = isTwincharge ? t.lblTwinchargeConfig : t.lblTurboConfig;
    }
    if (selectRadiatorType) {
      selectRadiatorType.disabled = !hasTurbo;
      selectRadiatorType.title = !hasTurbo ? t.radiatorLockedTitle || '' : '';
    }
    setFieldVisible(selectRadiatorType, hasTurbo);
    if (selectBoostControl) {
      const isBoosted = hasTurbo || hasSc;
      selectBoostControl.disabled = !isBoosted;
      selectBoostControl.title = isBoosted ? '' : t.boostControlLockedTitle || '';
      if (resetToDefaults) {
        if (adm === 'Supercompressor') {
          selectBoostControl.value = 'bypass_sc';
        } else if (hasTurbo && !hasSc && selectBoostControl.value === 'bypass_sc') {
          selectBoostControl.value = 'blow_off';
        }
      }
    }
    setFieldVisible(selectBoostControl, hasTurbo || hasSc);
    if (inputTurboBoost) {
      inputTurboBoost.disabled = !hasTurbo;
      if (!hasTurbo) {
        inputTurboBoost.value = '0.0';
      } else if (resetToDefaults || parseFloat(inputTurboBoost.value) <= 0) {
        inputTurboBoost.value = defs.turbo.toFixed(1);
      }
    }
    setFieldVisible(inputTurboBoost, hasTurbo);
    if (inputScBoost) {
      inputScBoost.disabled = !hasSc;
      if (!hasSc) {
        inputScBoost.value = '0.0';
      } else if (resetToDefaults || parseFloat(inputScBoost.value) <= 0) {
        inputScBoost.value = defs.sc.toFixed(1);
      }
    }
    setFieldVisible(inputScBoost, hasSc);
  }

  function syncFuelSystemUI() {
    if (!selectFuelSystem) return;
    const t = ICE_I18N[currentLang];
    const fuel = selectCombustivel?.value || 'Gasolina 95';
    const isDiesel = fuel === 'Diesel' || fuel === 'Biodiesel';
    if (isDiesel) {
      if (!selectFuelSystem.disabled && selectFuelSystem.value) {
        savedGasFuelSystem = selectFuelSystem.value;
      }
      selectFuelSystem.value = 'Injeção';
      selectFuelSystem.disabled = true;
      selectFuelSystem.title = t.dieselFuelSystemTitle || '';
    } else {
      if (selectFuelSystem.disabled) {
        selectFuelSystem.disabled = false;
        selectFuelSystem.value = savedGasFuelSystem === 'Carburador' ? 'Carburador' : 'Injeção';
      } else if (selectFuelSystem.value) {
        savedGasFuelSystem = selectFuelSystem.value;
      }
      selectFuelSystem.title = '';
    }
    setFieldVisible(selectFuelSystem, !isDiesel);
  }

  function setActivePage(pageIdx: number) {
    const prevPageIdx = currentPageIdx;
    const clamped = Math.max(0, Math.min(4, pageIdx | 0));
    currentPageIdx = clamped;
    if (clamped !== prevPageIdx) {
      cfgPageTitle?.closest('.config-bar-inferior')?.setAttribute(
        'data-page-dir',
        clamped > prevPageIdx ? 'next' : 'prev'
      );
    }
    const t = ICE_I18N[currentLang];
    const isLast = clamped === 4;
    const isFineTunerPage = clamped === 4;
    const showDyno = clamped === 2 || clamped === 3;
    const showRightCol = showDyno || isFineTunerPage;
    const isCompactRight = clamped === 2 || isFineTunerPage;
    for (let i = 0; i < 5; i++) {
      const pg = byId(`cfg-page-${i}`);
      const dot = byId(`page-dot-${i}`);
      if (pg) pg.classList.toggle('ativo', i === clamped);
      if (dot) {
        dot.classList.toggle('ativo', i === clamped);
        dot.setAttribute('aria-current', i === clamped ? 'page' : 'false');
      }
    }
    if (cfgPageTitle && t.pageTitles[clamped]) cfgPageTitle.textContent = t.pageTitles[clamped];
    if (btnPagePrev) btnPagePrev.disabled = clamped === 0;
    if (btnPageNext) btnPageNext.disabled = isLast;
    if (dashboardMain) {
      dashboardMain.classList.toggle('dyno-hidden', !showRightCol);
      dashboardMain.classList.toggle('dyno-compact', isCompactRight);
    }
    if (widgetDyno) widgetDyno.hidden = !showDyno;
    const isActiveShell =
      appState.activePowertrainMode === 'ice' || appState.activePowertrainMode === 'hybrid';
    if (isActiveShell) {
      document.body.classList.toggle('dyno-panel-visible', showDyno);
      document.body.classList.toggle('fine-tuner-page-open', isFineTunerPage);
      if (isFineTunerPage && !appState.isFineTunerEnabled()) {
        appState.setFineTunerEnabled(true);
      } else if (!isFineTunerPage) {
        explodedHandle?.clear();
      }
    }
    if (motor3D) motor3D.setRightPanelVisible(showRightCol, isCompactRight);
    if (showDyno) {
      if (clamped === 3 && prevPageIdx !== 3) {
        triggerDynoDrawIn(dynoCanvas);
      }
      redrawDyno();
      requestAnimationFrame(() => redrawDyno());
    }
    onStateUpdated?.();
  }

  function syncDamperSuggestionUI(params?: IceConfig) {
    const p = params || readEnginePayload();
    const stats = computeDamperWeightStats(p);
    engineSim.damperIdealKg = stats.idealKg;
    if (!btnDamperIdeal) return;
    const t = ICE_I18N[currentLang];
    const unitCc =
      (Math.PI / 4.0) * Math.pow(Math.max(10, p.bore) / 10.0, 2) * (Math.max(10, p.stroke) / 10.0);
    const isWankel = p.formato === 'WANKEL';
    const litros = ((unitCc * (isWankel ? 1.308 : 1.0) * p.cilindros) / 1000.0).toFixed(1);
    const motorTag = `${p.formato}${p.cilindros} · ${litros} L · ${p.combustivel}`;
    const statusTxt =
      stats.status === 'ok'
        ? t.damperStatusOk
        : stats.wRatio < 0.75
          ? t.damperStatusLight
          : t.damperStatusHeavy;
    const idealStr = stats.idealKg.toFixed(1);
    btnDamperIdeal.textContent = `${t.damperIdealPrefix}: ${idealStr} kg`;
    btnDamperIdeal.title = t.damperIdealTitle(motorTag, idealStr, statusTxt);
    btnDamperIdeal.dataset.idealKg = idealStr;
    btnDamperIdeal.classList.remove('warn', 'alert');
    if (stats.status === 'warn' || stats.status === 'alert') {
      btnDamperIdeal.classList.add(stats.status);
    }
  }

  function computeDynoData(params: IceConfig) {
    const res = computeIceDyno(params, hybridEnabled);
    engineSim.damperIdealKg = res.damperIdealKg;
    engineSim.inertiaFactor = res.inertiaFactor;
    engineSim.rotInertia = res.rotInertia;
    engineSim.maxRpm = res.maxRpm;
    engineSim.idleRpm = res.idleRpm;
    engineSim.dynoPoints = res.points;
    engineSim.peakPowerKw = res.peakPowerKw;
    engineSim.peakPowerRpm = res.peakPowerRpm;
    engineSim.peakTorqueNm = res.peakTorqueNm;
    engineSim.peakTorqueRpm = res.peakTorqueRpm;
    engineSim.icePeakPowerKw = res.icePeakPowerKw;
    engineSim.icePeakTorqueNm = res.icePeakTorqueNm;
    engineSim.evPeakPowerKw = res.evPeakPowerKw;

    syncUnitDisplays();
    syncGearboxTelemetry();
    updateRpmRedlineVisual(
      telemetryRpmPill,
      liveRpmValue,
      lblTelRpm,
      engineSim.on,
      engineSim.currentRpm,
      engineSim.maxRpm
    );
  }

  function syncEnginePowerUI() {
    const t = ICE_I18N[currentLang];
    if (btnEnginePower) {
      btnEnginePower.classList.toggle('ligado', engineSim.on);
      btnEnginePower.setAttribute('aria-pressed', engineSim.on ? 'true' : 'false');
    }
    if (btnEnginePowerLabel) {
      btnEnginePowerLabel.textContent = engineSim.on ? t.stopEngine : t.startEngine;
    }
    if (rangeThrottle) rangeThrottle.disabled = !engineSim.on;
    if (throttleControlWrap) throttleControlWrap.classList.toggle('disabled', !engineSim.on);
    if (!engineSim.on) {
      engineSim.spaceHeld = false;
      engineSim.preSpaceThrottlePct = 0;
      setThrottlePercent(0);
    } else {
      setThrottlePercent(engineSim.throttlePct);
    }
    updateRpmRedlineVisual(
      telemetryRpmPill,
      liveRpmValue,
      lblTelRpm,
      engineSim.on,
      engineSim.currentRpm,
      engineSim.maxRpm
    );
    redrawDyno();
  }

  function atualizarMotor3D() {
    const p = readEnginePayload();
    lastParams = p;
    const t = ICE_I18N[currentLang];
    const admDict = t.admOpts as Record<string, string>;
    const turboCfgDict = t.turboCfgOpts as Record<string, string>;
    const admLabel = admDict[p.admissao] || p.admissao;
    const hasBoostLayout =
      p.admissao === 'Biturbo' || p.admissao === 'Quad Turbo' || p.admissao === 'Twincharge';
    const turboCfgLabel = turboCfgDict[p.turbo_config] || p.turbo_config;
    const fullAdmLabel = hasBoostLayout ? `${admLabel} · ${turboCfgLabel}` : admLabel;
    const isWankel = p.formato === 'WANKEL';
    const fmtDisplay = isWankel
      ? `WANKEL ${p.cilindros}R`
      : p.formato === 'V' || p.formato === 'W'
        ? `${p.formato}${p.cilindros} (${p.v_angle}°)`
        : `${p.formato}${p.cilindros}`;
    const unitCc = (Math.PI / 4.0) * Math.pow(p.bore / 10.0, 2) * (p.stroke / 10.0);
    const litros = ((unitCc * (isWankel ? 1.308 : 1.0) * p.cilindros) / 1000.0).toFixed(2);

    const hybShort = (t.hybridTypeShort as Record<string, string>)[p.hybrid_type] || p.hybrid_type;
    const emArchShort =
      (t.emotorArchShort as Record<string, string>)[p.emotor_arch] || p.emotor_arch;
    const batArchShort =
      (t.batteryArchShort as Record<string, string>)[p.battery_arch] || p.battery_arch;

    if (motorNumCilindros) motorNumCilindros.textContent = String(p.cilindros);
    if (motor3dSpec) {
      if (hybridEnabled) {
        motor3dSpec.textContent = isWankel
          ? `WANKEL · ${litros} L · +${Math.round(p.emotor_kw)}kW ${emArchShort}`
          : `${p.formato} · ${litros} L · +${Math.round(p.emotor_kw)}kW · ${p.battery_kwh.toFixed(1)} kWh`;
      } else {
        motor3dSpec.textContent = isWankel ? `WANKEL · ${litros} L` : `${p.formato} · ${litros} L`;
      }
    }

    const matLabel = (t.matOpts as Record<string, string>)[p.material] || p.material;
    const pMatLabel =
      (t.pistonMatOpts as Record<string, string>)[p.piston_material] || p.piston_material;
    const fuelLabel = (t.fuelOpts as Record<string, string>)[p.combustivel] || p.combustivel;
    const fwShort = (t.flywheelShort as Record<string, string>)[p.flywheel] || p.flywheel;
    const dmpShort = (t.damperShort as Record<string, string>)[p.damper] || p.damper;
    const is2T = !isWankel && p.ciclo === '2T';
    if (sumArchVal) {
      const hybTag = hybridEnabled ? ` · ${hybShort}` : '';
      if (isWankel) {
        const portShort =
          (t.wankelPortingShort as Record<string, string>)[p.camshaft] || t.rotaryWord;
        const portCnt = parseInt(String(p.num_valvulas), 10) === 6 ? 6 : 4;
        sumArchVal.textContent = `${fmtDisplay} · ${portShort} · ${portCnt}P${hybTag}`;
      } else if (is2T) sumArchVal.textContent = `${fmtDisplay} · Reed${hybTag}`;
      else {
        const vtShort =
          p.camshaft === 'Freevalve' ? 'Freevalve' : `${p.camshaft} · ${p.num_valvulas}V`;
        sumArchVal.textContent = `${fmtDisplay} · ${vtShort}${hybTag}`;
      }
    }
    if (sumArchSub) {
      sumArchSub.textContent = hybridEnabled
        ? `${t.compShort} ${p.compression_ratio.toFixed(1)}:1 · ${emArchShort} (${p.hv_voltage}V)`
        : `${t.compShort} ${p.compression_ratio.toFixed(1)}:1`;
    }
    if (sumDispVal) {
      sumDispVal.textContent = hybridEnabled
        ? `${litros} L · +${Math.round(p.emotor_kw)} kW`
        : `${litros} L`;
    }
    if (sumGeoSub) {
      sumGeoSub.textContent = hybridEnabled
        ? `${p.bore.toFixed(0)}×${p.stroke.toFixed(0)} mm · ${p.max_rpm} RPM · ${p.battery_kwh.toFixed(1)} kWh`
        : `${p.bore.toFixed(0)}×${p.stroke.toFixed(0)} mm · ${p.max_rpm} RPM`;
    }
    const intTypeShort =
      (t.intakeTypeShort as Record<string, string>)[p.intake_type] || p.intake_type;
    const intMatShort =
      (t.intakeMatShort as Record<string, string>)[p.intake_material] || p.intake_material;
    const fuelSysKey = p.fuel_system === 'Carburador' ? 'Carburador' : 'Injeção';
    const fuelSysShort =
      (t.fuelSystemShort as Record<string, string>)[fuelSysKey] || fuelSysKey;
    const hasRadiator = ['Turbo', 'Biturbo', 'Quad Turbo', 'Twincharge'].includes(p.admissao);
    const radShort =
      (t.radiatorShort as Record<string, string>)[p.radiator_type] || p.radiator_type;
    const isBoostedAdm = p.admissao !== 'Atmosférico';
    const boostCtrlKey = p.boost_control || 'blow_off';
    const boostCtrlShort =
      (t.boostControlShort as Record<string, string>)[boostCtrlKey] || 'BOV';
    if (sumAdmVal) sumAdmVal.textContent = fullAdmLabel;
    if (sumAdmSub) {
      let pTxt = '0.0 bar';
      if (p.admissao === 'Supercompressor') pTxt = `+${p.sc_bar.toFixed(1)} bar`;
      else if (p.admissao === 'Twincharge') {
        pTxt = `+${p.turbo_bar.toFixed(1)} / +${p.sc_bar.toFixed(1)} bar`;
      } else if (p.admissao !== 'Atmosférico') {
        pTxt = `+${p.turbo_bar.toFixed(1)} bar`;
      }
      sumAdmSub.textContent = `${pTxt} · ${fuelSysShort} · ${intTypeShort} (${intMatShort})${hasRadiator ? ` · ${radShort}` : ''}${isBoostedAdm ? ` · ${boostCtrlShort}` : ''}`;
    }
    if (sumBuildVal) sumBuildVal.textContent = hybridEnabled ? `${matLabel} · ${batArchShort}` : matLabel;
    if (sumBuildSub) {
      const pWord = isWankel ? t.rotorMatWord : t.pistonWord;
      sumBuildSub.textContent = hybridEnabled
        ? `${pWord}: ${pMatLabel} · ${fuelLabel} · ${p.battery_chem} · ${fwShort} · ${dmpShort}`
        : `${pWord}: ${pMatLabel} · ${fuelLabel} · ${fwShort} · ${dmpShort}`;
    }
    syncDamperSuggestionUI(p);

    if (motor3D) {
      motor3D.setConfig({
        cilindros: p.cilindros,
        formato: p.formato,
        admissao: p.admissao,
        turboConfig: p.turbo_config,
        boostControl: p.boost_control,
        fuelSystem: p.fuel_system,
        intakeType: p.intake_type,
        intakeMaterial: p.intake_material,
        flywheel: p.flywheel,
        damper: p.damper,
        damperWeight: p.damper_weight,
        viewMode,
        gearboxType: p.gearbox_type,
        gearboxSpeeds: p.gearbox_speeds,
        gearRatios: p.gear_ratios,
        clutchType: p.clutch_type,
        clutchCount: p.clutch_count,
        finalDrive: p.final_drive,
        exhaustType: p.exhaust_type,
        exhaustTips: p.exhaust_tips,
        exhaustJunction: p.exhaust_junction,
        exhaustDiameter: p.exhaust_diameter,
        radiatorType: p.radiator_type,
        hybridType: p.hybrid_type,
        emotorArch: p.emotor_arch,
        emotorKw: p.emotor_kw,
        emotorWinding: p.emotor_winding,
        emotorCooling: p.emotor_cooling,
        inverterType: p.inverter_type,
        hvVoltage: p.hv_voltage,
        batteryArch: p.battery_arch,
        batteryChem: p.battery_chem,
        cellFormat: p.cell_format,
        batteryKwh: p.battery_kwh,
        hybridMode: p.hybrid_mode,
        hybridEnabled,
        bore: p.bore,
        stroke: p.stroke,
        maxRpm: p.max_rpm,
        ciclo: p.ciclo,
        combustivel: p.combustivel,
        vAngle: p.v_angle,
        material: p.material,
        pistonMaterial: p.piston_material,
        camshaft: p.camshaft,
        valveType: p.valve_type,
        numValvulas: p.num_valvulas,
        turboBar: p.turbo_bar,
        scBar: p.sc_bar,
      });
      syncCylinderPhaseHud();
    }
  }

  function aplicarAlertaLimits(lim: ReturnType<typeof evaluateIceLimits>) {
    if (inputRpm) inputRpm.classList.toggle('input-alerta', lim.overSpeed);
    if (inputCr) inputCr.classList.toggle('input-alerta', lim.overCr);
    const turboAlert =
      Boolean(inputTurboBoost && !inputTurboBoost.disabled) &&
      (lim.overTurboBoost || (lim.overBoost && !lim.overScBoost));
    const scAlert =
      Boolean(inputScBoost && !inputScBoost.disabled) &&
      (lim.overScBoost || (lim.overBoost && !lim.overTurboBoost));
    if (inputTurboBoost) inputTurboBoost.classList.toggle('input-alerta', turboAlert);
    if (inputScBoost) inputScBoost.classList.toggle('input-alerta', scAlert);
    if (rpmAlertaMsg) {
      rpmAlertaMsg.textContent = lim.alerta ? (lim.motivos || []).join(' | ') : '';
      rpmAlertaMsg.classList.toggle('ativo', lim.alerta);
    }
  }

  function atualizarWidget3() {
    const payload = readEnginePayload();
    syncDamperSuggestionUI(payload);
    computeDynoData(payload);
    const lim = evaluateIceLimits(payload, ICE_I18N[currentLang]);
    aplicarAlertaLimits(lim);
  }

  function atualizarDados() {
    atualizarMotor3D();
    atualizarWidget3();
    onStateUpdated?.();
  }

  const gearRatioCtrl = createGearRatioControls({
    sectionEl: gearRatiosSection,
    listEl: gearRatiosList,
    warningEl: gearRatiosWarning,
    formatInversionWarning: (pairs) => ICE_I18N[currentLang].gearRatioInvertedMsg(pairs),
    isEv: false,
    onChange: (nextRatios) => {
      customGearRatios = nextRatios;
      savedDiscreteRatios = [...nextRatios];
      hasCustomGearRatios = true;
      atualizarDados();
    },
  });

  function syncSubsystemUI() {
    const t = ICE_I18N[currentLang];
    const gb = selectGearboxType ? selectGearboxType.value : 'Manual';
    const spds = selectGearboxSpeeds ? parseInt(selectGearboxSpeeds.value, 10) || 6 : 6;
    const isEcvt = gb === 'E-CVT';
    if (selectGearboxSpeeds) {
      selectGearboxSpeeds.disabled = isEcvt;
      selectGearboxSpeeds.title = isEcvt ? t.gbSpeedsEcvtTitle || '' : '';
    }
    setFieldVisible(selectGearboxSpeeds, !isEcvt);
    const maxG = getIceMaxGears(gb, spds);
    if (!isEcvt) {
      if (maxG !== lastGearCountForRatios) {
        lastGearCountForRatios = maxG;
        customGearRatios = hasCustomGearRatios
          ? resolveGearRatios(maxG, savedDiscreteRatios, false)
          : getDefaultGearRatios(maxG, false);
      } else if (hasCustomGearRatios && customGearRatios.length === 1 && maxG > 1) {
        customGearRatios = resolveGearRatios(maxG, savedDiscreteRatios, false);
      }
      savedDiscreteRatios = [...customGearRatios];
    }
    customGearRatios = gearRatioCtrl.sync(maxG, customGearRatios, isEcvt);

    const rawClutch = selectClutchType ? selectClutchType.value : savedManualClutch;
    const rawPairing = resolveClutchForGearbox(gb, rawClutch);
    const candidateClutch =
      !rawPairing.locked && !rawPairing.allowedClutches.includes(rawClutch)
        ? savedManualClutch
        : rawClutch;
    const pairing = resolveClutchForGearbox(gb, candidateClutch);
    if (!pairing.locked) {
      savedManualClutch = pairing.clutchType;
    }
    if (selectClutchType) {
      Array.from(selectClutchType.options).forEach((opt) => {
        const allowed = pairing.allowedClutches.includes(opt.value);
        opt.disabled = !allowed;
        opt.hidden = !allowed;
      });
      selectClutchType.value = pairing.clutchType;
      selectClutchType.disabled = pairing.locked;
      selectClutchType.title = isEcvt
        ? t.clutchEcvtLockedTitle || ''
        : pairing.locked
          ? t.clutchLockedByGbTitle || ''
          : '';
    }
    setFieldVisible(selectClutchType, !isEcvt);

    const cl = pairing.clutchType;
    const isMultiClutch =
      !isEcvt && (gb === 'Multi-Embraiagem' || cl === 'Multi-Embraiagem');
    if (wrapClutchCount) wrapClutchCount.hidden = !isMultiClutch;
    const clCount = selectClutchCount
      ? Math.max(3, Math.min(6, parseInt(selectClutchCount.value, 10) || 3))
      : 3;
    const clShort = isEcvt
      ? (t.clutchShort as Record<string, string>)[cl] || cl
      : gb === 'DCT'
        ? (t.clutchShort as Record<string, string>)['Dupla Embraiagem'] || t.clutchCountShort(2)
        : isMultiClutch
          ? t.clutchCountShort(clCount)
          : (t.clutchShort as Record<string, string>)[cl] || cl;
    const fdVal = inputFinalDrive
      ? Math.max(2.0, Math.min(5.0, parseFloat(inputFinalDrive.value) || 3.73))
      : 3.73;
    const gbSpdSummary = isEcvt ? t.gbSteplessLabel || 'Stepless' : `${spds}M`;
    const gbSpdBtn = isEcvt ? t.gbSteplessShort || 'Stepless' : `${spds}M`;
    if (gearboxSummaryInfo) {
      gearboxSummaryInfo.textContent = `${gb} · ${gbSpdSummary} · ${clShort} · ${fdVal.toFixed(2)}:1`;
    }

    const fmtCur = selectFormato?.value || 'I';
    const supportsJunc = EXHAUST_JUNCTION_FORMATS.includes(fmtCur);
    if (selectExhaustJunction) {
      if (supportsJunc) {
        if (selectExhaustJunction.disabled) {
          selectExhaustJunction.value = savedDualExhaustJunction || 'X-Pipe';
          selectExhaustJunction.disabled = false;
        } else if (selectExhaustJunction.value) {
          savedDualExhaustJunction = selectExhaustJunction.value;
        }
      } else {
        if (!selectExhaustJunction.disabled && selectExhaustJunction.value) {
          savedDualExhaustJunction = selectExhaustJunction.value;
        }
        selectExhaustJunction.value = 'Sem União';
        selectExhaustJunction.disabled = true;
      }
    }
    setFieldVisible(selectExhaustJunction, supportsJunc);

    const exType = selectExhaustType ? selectExhaustType.value : 'OEM Catalisador';
    const exJunc = supportsJunc && selectExhaustJunction ? selectExhaustJunction.value : 'Sem União';
    const juncShort = supportsJunc
      ? (t.exhJunctionShort as Record<string, string>)[exJunc] || exJunc
      : t.exhSingleBankLabel;
    const exDiam = inputExhaustDiameter
      ? Math.max(35, Math.min(140, Math.round(parseFloat(inputExhaustDiameter.value) || 63)))
      : 63;
    const noteTxt = (t.exhFlowNotes as Record<string, string>)[exType] || exType;
    if (exhaustSoundNote) exhaustSoundNote.textContent = `${noteTxt} · ${juncShort} · ${exDiam} mm`;

    const hybType = selectHybridType ? selectHybridType.value : 'PHEV P2+P4';
    const hybShort = (t.hybridTypeShort as Record<string, string>)[hybType] || hybType;
    const emArch = selectEmotorArch ? selectEmotorArch.value : 'PMSM Radial';
    const emArchShort = (t.emotorArchShort as Record<string, string>)[emArch] || emArch;
    const emKw = inputEmotorKw
      ? Math.max(5, Math.min(600, Math.round(parseFloat(inputEmotorKw.value) || 165)))
      : 165;
    const batArch = selectBatteryArch ? selectBatteryArch.value : 'Sub-Piso';
    const batArchShort = (t.batteryArchShort as Record<string, string>)[batArch] || batArch;
    const batKwhRaw = inputBatteryKwh
      ? Math.max(0.5, Math.min(60, parseFloat(inputBatteryKwh.value) || 18.5))
      : 18.5;
    if (electricSummaryInfo) {
      electricSummaryInfo.textContent = `${hybShort} · ${emArchShort} ${emKw} kW · ${batArchShort} ${batKwhRaw.toFixed(1)} kWh`;
    }

    const isElectricView = viewMode === 'electric' || viewMode === 'emotor' || viewMode === 'battery';
    if (btnTopEngine) {
      btnTopEngine.style.display = 'inline-flex';
      btnTopEngine.classList.toggle('ativo', viewMode === 'engine');
      btnTopEngine.setAttribute('aria-pressed', viewMode === 'engine' ? 'true' : 'false');
    }
    if (btnTopGearbox) {
      btnTopGearbox.textContent = `${t.topGearbox} · ${gbSpdBtn}`;
      btnTopGearbox.classList.toggle('ativo', viewMode === 'gearbox' || activeTopPopover === 'gearbox');
      btnTopGearbox.setAttribute('aria-expanded', activeTopPopover === 'gearbox' ? 'true' : 'false');
    }
    if (btnTopExhaust) {
      btnTopExhaust.textContent = `${t.topExhaust} · ${exDiam}mm`;
      btnTopExhaust.classList.toggle('ativo', viewMode === 'exhaust' || activeTopPopover === 'exhaust');
      btnTopExhaust.setAttribute('aria-expanded', activeTopPopover === 'exhaust' ? 'true' : 'false');
    }
    if (btnTopElectric) {
      btnTopElectric.style.display = hybridEnabled ? 'inline-flex' : 'none';
      btnTopElectric.textContent = `${t.topElectric} · ${emKw}kW`;
      btnTopElectric.classList.toggle('ativo', isElectricView || activeTopPopover === 'electric');
      btnTopElectric.setAttribute('aria-expanded', activeTopPopover === 'electric' ? 'true' : 'false');
    }
    if (btnElViewBoth) btnElViewBoth.classList.toggle('ativo', viewMode === 'electric');
    if (btnElViewMotor) btnElViewMotor.classList.toggle('ativo', viewMode === 'emotor');
    if (btnElViewBattery) btnElViewBattery.classList.toggle('ativo', viewMode === 'battery');
    if (btnTopAll) {
      const isAll = viewMode === 'all';
      btnTopAll.classList.toggle('ativo', isAll);
      btnTopAll.setAttribute('aria-pressed', isAll ? 'true' : 'false');
    }
    syncCylinderPhaseHud();
  }

  function setViewAndPopover(
    mode: IceViewMode | null,
    popoverWhich: 'gearbox' | 'exhaust' | 'electric' | null
  ) {
    if (mode !== null) viewMode = mode;
    activeTopPopover = popoverWhich;
    if (popoverGearbox) popoverGearbox.classList.toggle('aberto', activeTopPopover === 'gearbox');
    if (popoverExhaust) popoverExhaust.classList.toggle('aberto', activeTopPopover === 'exhaust');
    if (popoverElectric) popoverElectric.classList.toggle('aberto', activeTopPopover === 'electric');
    syncSubsystemUI();
    atualizarMotor3D();
  }

  function applyLanguage() {
    const t = ICE_I18N[currentLang];
    if (
      appState.activePowertrainMode === 'ice' ||
      appState.activePowertrainMode === 'hybrid'
    ) {
      document.documentElement.lang = currentLang;
    }
    const setTxt = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('btn-3d-autorotate', t.autoRotate);
    setTxt('btn-3d-reset', t.resetView);
    setTxt('lbl-throttle-pos', t.throttleLabel);
    setTxt('lbl-tel-rpm', t.telRpm);
    setTxt('lbl-tel-gear', t.telGear);
    if (telemetryGearPill) telemetryGearPill.title = t.gearTitle;
    if (btnGearDown) {
      btnGearDown.title = t.gearDownTitle;
      btnGearDown.setAttribute('aria-label', t.gearDownTitle);
    }
    if (btnGearUp) {
      btnGearUp.title = t.gearUpTitle;
      btnGearUp.setAttribute('aria-label', t.gearUpTitle);
    }
    setTxt('lbl-tel-geo', t.telGeo);
    setTxt('lbl-cyl-phase-title', t.phaseHudTitle);
    setTxt('lbl-phase-int', t.phaseIntake);
    setTxt('lbl-phase-comp', t.phaseComp);
    setTxt('lbl-phase-exp', t.phasePower);
    setTxt('lbl-phase-exh', t.phaseExhaust);
    setTxt('dyno-title', t.dynoTitle);
    setTxt('lbl-est-power', t.estPower);
    setTxt('lbl-est-torque', t.estTorque);
    setTxt('lbl-sum-arch', t.lblSumArch);
    setTxt('lbl-sum-disp', t.lblSumDisp);
    setTxt('lbl-sum-adm', t.lblSumAdm);
    setTxt('lbl-sum-build', t.lblSumBuild);
    if (cfgPageTitle && t.pageTitles[currentPageIdx]) {
      cfgPageTitle.textContent = t.pageTitles[currentPageIdx];
    }
    t.tabLabels?.forEach((lbl, idx) => {
      const dot = byId(`page-dot-${idx}`);
      if (dot) dot.textContent = lbl;
    });
    if (btnPagePrev) {
      btnPagePrev.title = t.pagePrevTitle;
      btnPagePrev.setAttribute('aria-label', t.pagePrevTitle);
    }
    if (btnPageNext) {
      btnPageNext.title = t.pageNextTitle;
      btnPageNext.setAttribute('aria-label', t.pageNextTitle);
    }
    setTxt('lbl-formato', t.lblFormato);
    setTxt('lbl-bore', t.lblBore);
    setTxt('lbl-stroke', t.lblStroke);
    setTxt('lbl-v-angle', t.lblVAngle);
    setTxt('lbl-v8-sound', t.lblV8Sound);
    setTxt('lbl-material', t.lblMaterial);
    setTxt('lbl-camshaft', t.lblCamshaft);
    setTxt('lbl-valve-type', t.lblValveType);
    setTxt('lbl-valves', t.lblValves);
    setTxt('lbl-flywheel', t.lblFlywheel);
    setTxt('lbl-damper', t.lblDamper);
    setTxt('lbl-damper-weight', t.lblDamperWeight);
    if (inputDamperWeight) inputDamperWeight.setAttribute('aria-label', t.damperWeightAria);
    setTxt('lbl-admissao', t.lblAdmissao);
    setTxt(
      'lbl-turbo-config',
      selectAdmissao?.value === 'Twincharge' ? t.lblTwinchargeConfig : t.lblTurboConfig
    );
    setTxt('lbl-fuel-system', t.lblFuelSystem);
    setTxt('lbl-intake-type', t.lblIntakeType);
    setTxt('lbl-intake-material', t.lblIntakeMaterial);
    setTxt('lbl-radiator-type', t.lblRadiatorType);
    setTxt('lbl-boost-control', t.lblBoostControl);
    setTxt('lbl-combustivel', t.lblCombustivel);
    setTxt('lbl-turbo-boost', t.lblTurboBoost);
    setTxt('lbl-sc-boost', t.lblScBoost);
    setTxt('lbl-cr', t.lblCr);
    setTxt('lbl-rpm', t.lblRpm);
    setTxt('lbl-hybrid-type', t.lblHybridType);
    setTxt('lbl-emotor-arch', t.lblEmotorArch);
    setTxt('lbl-emotor-kw', t.lblEmotorKw);
    setTxt('lbl-battery-arch', t.lblBatteryArch);
    setTxt('lbl-battery-chem', t.lblBatteryChem);
    setTxt('lbl-battery-kwh', t.lblBatteryKwh);
    setTxt('dyno-legend-ice', t.dynoLegendIce);

    if (btnCutaway) {
      const isCut = motor3D ? motor3D.cutaway : true;
      btnCutaway.textContent = isCut ? t.cutawayOn : t.cutawayOff;
      btnCutaway.title = t.cutawayTitle;
    }
    explodedHandle?.syncUI();
    if (btnAutoRotate3D) btnAutoRotate3D.title = t.autoRotateTitle;
    if (btnReset3D) btnReset3D.title = t.resetViewTitle;
    if (throttleControlWrap) throttleControlWrap.title = t.throttleTitle;
    if (rangeThrottle) rangeThrottle.setAttribute('aria-label', t.throttleAria);
    if (btnUnitToggle) btnUnitToggle.title = t.unitBtnTitle;
    if (btnSlowMo) btnSlowMo.title = t.slowMoTitle;
    if (btnSlowMoLabel) {
      btnSlowMoLabel.textContent =
        engineSim.slowMo > 1 ? `${t.slowMo} ${engineSim.slowMo}x` : t.slowMo;
    }
    engineAudio.syncUI();

    const mapOpts = (sel: HTMLSelectElement | null, dict: Record<string, string> | undefined) => {
      if (!sel || !dict) return;
      Array.from(sel.options).forEach((opt) => {
        if (dict[opt.value]) opt.textContent = dict[opt.value];
      });
    };
    mapOpts(selectFormato, t.fmtOpts as Record<string, string>);
    mapOpts(selectVAngle, t.vOpts as Record<string, string>);
    mapOpts(selectV8Sound, t.v8SoundOpts as Record<string, string>);
    mapOpts(selectMaterial, t.matOpts as Record<string, string>);
    mapOpts(selectPistonMaterial, t.pistonMatOpts as Record<string, string>);
    syncCycleAndValvetrainUI();
    mapOpts(selectFlywheel, t.flywheelOpts as Record<string, string>);
    mapOpts(selectDamper, t.damperOpts as Record<string, string>);
    mapOpts(selectAdmissao, t.admOpts as Record<string, string>);
    mapOpts(selectTurboConfig, t.turboCfgOpts as Record<string, string>);
    mapOpts(selectFuelSystem, t.fuelSystemOpts as Record<string, string>);
    mapOpts(selectIntakeType, t.intakeTypeOpts as Record<string, string>);
    mapOpts(selectIntakeMaterial, t.intakeMatOpts as Record<string, string>);
    mapOpts(selectRadiatorType, t.radiatorOpts as Record<string, string>);
    mapOpts(selectBoostControl, t.boostControlOpts as Record<string, string>);
    mapOpts(selectCombustivel, t.fuelOpts as Record<string, string>);
    mapOpts(selectGearboxType, t.gbTypeOpts as Record<string, string>);
    mapOpts(selectGearboxSpeeds, t.gbSpeedOpts as Record<string, string>);
    mapOpts(selectClutchType, t.clutchOpts as Record<string, string>);
    mapOpts(selectClutchCount, t.clutchCountOpts as Record<string, string>);
    mapOpts(selectExhaustType, t.exhTypeOpts as Record<string, string>);
    mapOpts(selectExhaustTips, t.exhTipsOpts as Record<string, string>);
    mapOpts(selectExhaustJunction, t.exhJunctionOpts as Record<string, string>);
    mapOpts(selectHybridType, t.hybridTypeOpts as Record<string, string>);
    mapOpts(selectEmotorArch, t.emotorArchOpts as Record<string, string>);
    mapOpts(selectEmotorWinding, t.emotorWindingOpts as Record<string, string>);
    mapOpts(selectEmotorCooling, t.emotorCoolingOpts as Record<string, string>);
    mapOpts(selectInverterType, t.inverterOpts as Record<string, string>);
    mapOpts(selectHvVoltage, t.hvVoltageOpts as Record<string, string>);
    mapOpts(selectHybridMode, t.hybridModeOpts as Record<string, string>);
    mapOpts(selectBatteryArch, t.batteryArchOpts as Record<string, string>);
    mapOpts(selectBatteryChem, t.batteryChemOpts as Record<string, string>);
    mapOpts(selectCellFormat, t.cellFormatOpts as Record<string, string>);

    setTxt('gb-panel-title', t.gbPanelTitle);
    setTxt('lbl-gb-type', t.lblGbType);
    setTxt('lbl-gb-speeds', t.lblGbSpeeds);
    setTxt('lbl-clutch-type', t.lblClutchType);
    setTxt('lbl-clutch-count', t.lblClutchCount);
    setTxt('lbl-gb-final', t.lblGbFinal);
    setTxt('lbl-gear-ratios', t.lblGearRatios);
    setTxt('btn-gear-ratios-reset', t.btnGearReset);
    setTxt('exh-panel-title', t.exhPanelTitle);
    setTxt('lbl-exh-type', t.lblExhType);
    setTxt('lbl-exh-tips', t.lblExhTips);
    setTxt('lbl-exh-junction', t.lblExhJunction);
    if (selectExhaustJunction) selectExhaustJunction.title = t.exhJuncTitle;
    setTxt('lbl-exh-diam', t.lblExhDiam);
    setTxt('el-panel-title', t.elPanelTitle);
    setTxt('btn-el-view-both', t.elViewBoth);
    setTxt('btn-el-view-motor', t.elViewMotor);
    setTxt('btn-el-view-battery', t.elViewBattery);
    setTxt('lbl-em-winding', t.lblEmWinding);
    setTxt('lbl-em-cooling', t.lblEmCooling);
    setTxt('lbl-inverter-type', t.lblInverterType);
    setTxt('lbl-hv-voltage', t.lblHvVoltage);
    setTxt('lbl-hybrid-mode', t.lblHybridMode);
    setTxt('lbl-cell-format', t.lblCellFormat);
    setTxt('btn-back-launcher', t.backLauncher);
    if (btnBackLauncher) btnBackLauncher.title = t.backLauncherTitle;
    setTxt('btn-top-engine', t.topEngine);
    setTxt('btn-top-all', t.topAll);
    setTxt('btn-gb-back-engine', t.viewEngineBtn);
    setTxt('btn-exh-back-engine', t.viewEngineBtn);
    setTxt('btn-el-back-engine', t.viewEngineBtn);
    if (btnTopEngine) btnTopEngine.title = t.topEngineTitle;
    if (btnTopGearbox) btnTopGearbox.title = t.topGearboxTitle;
    if (btnTopExhaust) btnTopExhaust.title = t.topExhaustTitle;
    if (btnTopElectric) btnTopElectric.title = t.topElectricTitle;
    if (btnTopAll) btnTopAll.title = t.topAllTitle;
    if (iceSubsystemsNav) {
      iceSubsystemsNav.setAttribute(
        'aria-label',
        hybridEnabled ? t.subsystemsNavAriaHybrid : t.subsystemsNavAriaIce
      );
    }

    syncSubsystemUI();
    syncBoostControls(false);
    syncFuelSystemUI();
    syncCylinderOptionsForFormat();
    if (selectValves) {
      Array.from(selectValves.options).forEach((opt) => {
        opt.textContent = `${opt.value} ${t.valvesUnit}`;
      });
    }

    syncEnginePowerUI();
    atualizarMotor3D();
    atualizarWidget3();
  }

  // Event bindings
  let explodedHandle: ExplodedInspectHandle | null = null;
  if (motor3D) {
    explodedHandle = bindExplodedAndHoverControls({
      viewer: motor3D,
      btnExploded,
      shellRootId: 'app-ice',
      getLang: () => currentLang,
      getLabels: () => {
        const t = ICE_I18N[currentLang];
        return { on: t.explodedOn, off: t.explodedOff, title: t.explodedTitle };
      },
    });
    btnCutaway?.addEventListener('click', () => {
      motor3D.cutaway = !motor3D.cutaway;
      btnCutaway.classList.toggle('ativo', motor3D.cutaway);
      btnCutaway.setAttribute('aria-pressed', motor3D.cutaway ? 'true' : 'false');
      const t = ICE_I18N[currentLang];
      btnCutaway.textContent = motor3D.cutaway ? t.cutawayOn : t.cutawayOff;
      motor3D._needsRender = true;
    });
    btnAutoRotate3D?.addEventListener('click', () => {
      motor3D.autoRotate = !motor3D.autoRotate;
      btnAutoRotate3D.classList.toggle('ativo', motor3D.autoRotate);
      btnAutoRotate3D.setAttribute('aria-pressed', motor3D.autoRotate ? 'true' : 'false');
    });
    btnReset3D?.addEventListener('click', () => motor3D.resetView());
  }

  btnEnginePower?.addEventListener('click', () => {
    engineSim.on = !engineSim.on;
    if (engineSim.on) {
      engineAudio.unlock();
      triggerEngineStartPulse(btnEnginePower, throttleControlWrap);
      if (engineSim.currentRpm < Math.max(300, engineSim.idleRpm * 0.45)) {
        starterStartAt = performance.now();
      } else {
        starterStartAt = 0;
        engineSim.currentRpm = Math.max(engineSim.currentRpm, engineSim.idleRpm * 0.7);
      }
    } else {
      starterStartAt = 0;
      engineAudio.silence();
    }
    syncEnginePowerUI();
  });

  const releaseSpaceThrottle = () => {
    if (!engineSim.spaceHeld) return;
    engineSim.spaceHeld = false;
    setThrottlePercent(engineSim.on ? engineSim.preSpaceThrottlePct || 0 : 0);
  };

  if (rangeThrottle) {
    const onThrottleInput = () => {
      if (!engineSim.on) {
        setThrottlePercent(0);
        return;
      }
      engineAudio.unlock();
      engineSim.spaceHeld = false;
      setThrottlePercent(rangeThrottle.value);
    };
    rangeThrottle.addEventListener('input', onThrottleInput);
    rangeThrottle.addEventListener('change', onThrottleInput);
  }

  window.addEventListener('blur', releaseSpaceThrottle);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseSpaceThrottle();
  });
  btnGearDown?.addEventListener('click', () => shiftGear(-1));
  btnGearUp?.addEventListener('click', () => shiftGear(1));

  window.addEventListener('keydown', (e) => {
    if (
      appState.activePowertrainMode !== 'ice' &&
      appState.activePowertrainMode !== 'hybrid'
    ) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement as HTMLElement | null;
    const isTypingField =
      active &&
      ((active.tagName === 'INPUT' && active !== rangeThrottle) ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT');
    if (isTypingField) return;

    if ((e.code === 'KeyQ' || e.key.toLowerCase() === 'q') && !e.repeat) {
      e.preventDefault();
      shiftGear(-1);
      return;
    }
    if ((e.code === 'KeyE' || e.key.toLowerCase() === 'e') && !e.repeat) {
      e.preventDefault();
      shiftGear(1);
      return;
    }

    if (e.code !== 'Space' || !engineSim.on) return;
    if (
      active &&
      active !== document.body &&
      active !== rangeThrottle &&
      active !== motorCanvas &&
      active.id !== 'motor-bg-stage'
    ) {
      return;
    }
    if (e.cancelable) e.preventDefault();
    engineAudio.unlock();
    if (!engineSim.spaceHeld) {
      engineSim.preSpaceThrottlePct = engineSim.throttlePct || 0;
      engineSim.spaceHeld = true;
    }
    setThrottlePercent(100);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') releaseSpaceThrottle();
  });

  btnUnitToggle?.addEventListener('click', () => {
    engineSim.unitMode = engineSim.unitMode === 'metric' ? 'imperial' : 'metric';
    syncUnitDisplays();
  });

  btnSlowMo?.addEventListener('click', () => {
    engineSim.slowMo =
      engineSim.slowMo === 1 ? 2 : engineSim.slowMo === 2 ? 5 : engineSim.slowMo === 5 ? 10 : 1;
    const ativo = engineSim.slowMo > 1;
    btnSlowMo.classList.toggle('slow-ativo', ativo);
    btnSlowMo.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    if (btnSlowMoLabel) {
      const t = ICE_I18N[currentLang];
      btnSlowMoLabel.textContent = ativo ? `${t.slowMo} ${engineSim.slowMo}x` : t.slowMo;
    }
  });

  const onFormatChanged = () => {
    syncCylinderOptionsForFormat();
    syncSubsystemUI();
    atualizarDados();
  };
  selectFormato?.addEventListener('input', onFormatChanged);
  selectFormato?.addEventListener('change', onFormatChanged);
  selectCilindros?.addEventListener('change', () => {
    syncV8SoundUI();
    atualizarDados();
  });
  selectAdmissao?.addEventListener('change', () => {
    syncBoostControls(true);
    atualizarDados();
  });
  selectTurboConfig?.addEventListener('change', atualizarDados);
  selectBoostControl?.addEventListener('change', atualizarDados);
  selectCamshaft?.addEventListener('change', () => {
    if (selectCamshaft.value === 'Freevalve' && selectValveType) {
      selectValveType.value = 'Freevalve';
    } else if (
      selectCamshaft.value !== 'Freevalve' &&
      selectValveType &&
      selectValveType.value === 'Freevalve'
    ) {
      selectValveType.value = 'Molas';
    }
  });
  selectValveType?.addEventListener('change', () => {
    if (selectValveType.value === 'Freevalve' && selectCamshaft) {
      selectCamshaft.value = 'Freevalve';
    } else if (
      selectValveType.value !== 'Freevalve' &&
      selectCamshaft &&
      selectCamshaft.value === 'Freevalve'
    ) {
      selectCamshaft.value = 'DOHC';
    }
  });

  btnTopEngine?.addEventListener('click', () => setViewAndPopover('engine', null));
  btnTopAll?.addEventListener('click', () =>
    setViewAndPopover(viewMode === 'all' ? 'engine' : 'all', null)
  );
  btnGbBackEngine?.addEventListener('click', () => setViewAndPopover('engine', null));
  btnExhBackEngine?.addEventListener('click', () => setViewAndPopover('engine', null));
  btnElBackEngine?.addEventListener('click', () => setViewAndPopover('engine', null));

  const bindSubViewBtn = (
    btn: HTMLButtonElement | null,
    modeName: 'gearbox' | 'exhaust'
  ) => {
    btn?.addEventListener('click', () => {
      if (viewMode !== modeName) setViewAndPopover(modeName, modeName);
      else setViewAndPopover(modeName, activeTopPopover === modeName ? null : modeName);
    });
  };
  bindSubViewBtn(btnTopGearbox, 'gearbox');
  bindSubViewBtn(btnTopExhaust, 'exhaust');

  btnTopElectric?.addEventListener('click', () => {
    const inElectric =
      viewMode === 'electric' || viewMode === 'emotor' || viewMode === 'battery';
    if (!inElectric) setViewAndPopover('electric', 'electric');
    else setViewAndPopover(viewMode, activeTopPopover === 'electric' ? null : 'electric');
  });
  btnElViewBoth?.addEventListener('click', () => setViewAndPopover('electric', 'electric'));
  btnElViewMotor?.addEventListener('click', () => setViewAndPopover('emotor', 'electric'));
  btnElViewBattery?.addEventListener('click', () => setViewAndPopover('battery', 'electric'));
  btnCloseGearbox?.addEventListener('click', () => setViewAndPopover(viewMode, null));
  btnCloseExhaust?.addEventListener('click', () => setViewAndPopover(viewMode, null));
  btnCloseElectric?.addEventListener('click', () => setViewAndPopover(viewMode, null));

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (
      appState.activePowertrainMode !== 'ice' &&
      appState.activePowertrainMode !== 'hybrid'
    ) {
      return;
    }
    if (document.body.classList.contains('clear-view-active')) return;
    const settingsModal = document.getElementById('settings-backdrop');
    const dbModal = document.getElementById('db-backdrop');
    const guideModal = document.getElementById('guide-backdrop');
    const modalOpen =
      (settingsModal && !settingsModal.hidden) ||
      (dbModal && !dbModal.hidden) ||
      (guideModal && !guideModal.hidden);
    if (modalOpen) return;
    if (activeTopPopover !== null || viewMode !== 'engine') {
      setViewAndPopover('engine', null);
    }
  });

  selectHybridType?.addEventListener('change', () => {
    const pre = HYBRID_PRESETS[selectHybridType.value];
    if (pre) {
      if (inputEmotorKw) inputEmotorKw.value = String(pre.kw);
      if (selectEmotorArch) selectEmotorArch.value = pre.eArch;
      if (selectBatteryArch) selectBatteryArch.value = pre.bArch;
      if (selectBatteryChem) selectBatteryChem.value = pre.chem;
      if (inputBatteryKwh) inputBatteryKwh.value = String(pre.kwh);
      if (selectHvVoltage) selectHvVoltage.value = pre.v;
      if (selectInverterType) selectInverterType.value = pre.inv;
      if (selectEmotorCooling) selectEmotorCooling.value = pre.cool;
    }
    syncSubsystemUI();
    atualizarDados();
  });

  btnGearRatiosReset?.addEventListener('click', () => {
    const gb = selectGearboxType ? selectGearboxType.value : 'Manual';
    const spds = selectGearboxSpeeds ? parseInt(selectGearboxSpeeds.value, 10) || 6 : 6;
    const maxG = getIceMaxGears(gb, spds);
    lastGearCountForRatios = maxG;
    hasCustomGearRatios = false;
    customGearRatios = getDefaultGearRatios(maxG, false);
    if (gb !== 'E-CVT') savedDiscreteRatios = [...customGearRatios];
    gearRatioCtrl.sync(maxG, customGearRatios, gb === 'E-CVT');
    atualizarDados();
  });

  if (rangeFinalDrive && inputFinalDrive) {
    rangeFinalDrive.addEventListener('input', () => {
      inputFinalDrive.value = Number(rangeFinalDrive.value).toFixed(2);
      syncSubsystemUI();
      atualizarDados();
    });
    inputFinalDrive.addEventListener('input', () => {
      const raw = parseFloat(inputFinalDrive.value);
      if (Number.isFinite(raw)) {
        if (raw > 5.0) inputFinalDrive.value = '5.00';
        rangeFinalDrive.value = String(Math.max(2.0, Math.min(5.0, raw)));
      }
      syncSubsystemUI();
      atualizarDados();
    });
    inputFinalDrive.addEventListener('change', () => {
      const raw = parseFloat(inputFinalDrive.value);
      const clamped = Math.max(
        2.0,
        Math.min(5.0, Math.round((Number.isFinite(raw) ? raw : 3.73) * 100) / 100)
      );
      const formatted = clamped.toFixed(2);
      inputFinalDrive.value = formatted;
      rangeFinalDrive.value = formatted;
      syncSubsystemUI();
      atualizarDados();
    });
  }

  if (rangeExhaustDiameter && inputExhaustDiameter) {
    rangeExhaustDiameter.addEventListener('input', () => {
      inputExhaustDiameter.value = rangeExhaustDiameter.value;
      syncSubsystemUI();
      atualizarDados();
    });
    inputExhaustDiameter.addEventListener('input', () => {
      const raw = parseFloat(inputExhaustDiameter.value);
      if (Number.isFinite(raw)) {
        rangeExhaustDiameter.value = String(Math.max(35, Math.min(140, Math.round(raw))));
      }
      syncSubsystemUI();
      atualizarDados();
    });
    inputExhaustDiameter.addEventListener('change', () => {
      const clamped = Math.max(
        35,
        Math.min(140, Math.round(parseFloat(inputExhaustDiameter.value) || 63))
      );
      inputExhaustDiameter.value = String(clamped);
      rangeExhaustDiameter.value = String(clamped);
      syncSubsystemUI();
      atualizarDados();
    });
  }

  [
    selectGearboxType,
    selectGearboxSpeeds,
    selectClutchType,
    selectClutchCount,
    selectExhaustType,
    selectExhaustTips,
    selectExhaustJunction,
    selectEmotorArch,
    selectEmotorWinding,
    selectEmotorCooling,
    selectInverterType,
    selectHvVoltage,
    selectHybridMode,
    selectBatteryArch,
    selectBatteryChem,
    selectCellFormat,
  ].forEach((el) => {
    el?.addEventListener('change', () => {
      syncSubsystemUI();
      atualizarDados();
    });
  });

  [inputEmotorKw, inputBatteryKwh].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', () => {
      syncSubsystemUI();
      atualizarDados();
    });
    el.addEventListener('change', () => {
      syncSubsystemUI();
      atualizarDados();
    });
  });

  if (inputDamperWeight) {
    inputDamperWeight.addEventListener('input', () => {
      const raw = parseFloat(inputDamperWeight.value);
      if (Number.isFinite(raw) && raw > 2000) inputDamperWeight.value = '2000';
      atualizarDados();
    });
    inputDamperWeight.addEventListener('change', () => {
      const raw = parseFloat(inputDamperWeight.value);
      const clamped =
        Number.isFinite(raw) && raw > 0
          ? Math.max(0.1, Math.min(2000.0, raw))
          : engineSim.damperIdealKg || 3.2;
      inputDamperWeight.value = String(Math.round(clamped * 10) / 10);
      atualizarDados();
    });
  }

  btnDamperIdeal?.addEventListener('click', () => {
    const ideal = computeIdealDamperKg(readEnginePayload());
    if (inputDamperWeight) inputDamperWeight.value = ideal.toFixed(1);
    atualizarDados();
  });

  const bindNumericBounds = (
    el: HTMLInputElement | null,
    minVal: number,
    maxVal: number,
    fallbackVal: number,
    decimals: number,
    skipIfDisabled = false
  ) => {
    if (!el) return;
    el.addEventListener('input', () => {
      if (skipIfDisabled && el.disabled) return;
      const raw = parseFloat(el.value);
      if (Number.isFinite(raw) && raw > maxVal) el.value = String(maxVal);
      atualizarDados();
    });
    el.addEventListener('change', () => {
      if (skipIfDisabled && el.disabled) {
        atualizarDados();
        return;
      }
      const raw = parseFloat(el.value);
      const clamped =
        Number.isFinite(raw) && raw > 0
          ? Math.max(minVal, Math.min(maxVal, raw))
          : fallbackVal;
      el.value = decimals === 0 ? String(Math.round(clamped)) : clamped.toFixed(decimals);
      atualizarDados();
    });
  };

  bindNumericBounds(inputBore, 20.0, 1000.0, 86.0, 1, false);
  bindNumericBounds(inputStroke, 20.0, 1000.0, 86.0, 1, false);
  bindNumericBounds(inputCr, 4.0, 200.0, 10.0, 1, false);
  bindNumericBounds(inputTurboBoost, 0.1, 100.0, 1.5, 1, true);
  bindNumericBounds(inputScBoost, 0.1, 100.0, 0.8, 1, true);
  bindNumericBounds(inputRpm, 1000, 100000, 6500, 0, false);

  [
    selectVAngle,
    selectV8Sound,
    selectMaterial,
    selectPistonMaterial,
    selectCamshaft,
    selectValveType,
    selectValves,
    selectFlywheel,
    selectDamper,
    selectIntakeType,
    selectIntakeMaterial,
    selectRadiatorType,
  ].forEach((el) => {
    el?.addEventListener('input', atualizarDados);
    el?.addEventListener('change', atualizarDados);
  });

  if (selectCombustivel) {
    const onFuelChange = () => {
      syncFuelSystemUI();
      atualizarDados();
    };
    selectCombustivel.addEventListener('input', onFuelChange);
    selectCombustivel.addEventListener('change', onFuelChange);
  }
  if (selectFuelSystem) {
    const onFuelSysChange = () => {
      if (!selectFuelSystem.disabled && selectFuelSystem.value) {
        savedGasFuelSystem = selectFuelSystem.value;
      }
      atualizarDados();
    };
    selectFuelSystem.addEventListener('input', onFuelSysChange);
    selectFuelSystem.addEventListener('change', onFuelSysChange);
  }

  btnPagePrev?.addEventListener('click', () => setActivePage(currentPageIdx - 1));
  btnPageNext?.addEventListener('click', () => setActivePage(currentPageIdx + 1));
  for (let pi = 0; pi < 5; pi++) {
    byId(`page-dot-${pi}`)?.addEventListener('click', () => setActivePage(pi));
  }
  btnBackLauncher?.addEventListener('click', onShowLauncher);
  window.addEventListener('resize', redrawDyno);

  syncCylinderOptionsForFormat();
  syncBoostControls(false);
  syncFuelSystemUI();
  syncSubsystemUI();
  syncEnginePowerUI();
  setActivePage(0);
  atualizarDados();

  return {
    activate(isHybrid: boolean, lang: AppLang) {
      hybridEnabled = Boolean(isHybrid);
      if (
        !hybridEnabled &&
        (viewMode === 'electric' || viewMode === 'emotor' || viewMode === 'battery')
      ) {
        viewMode = 'engine';
      }
      if (!hybridEnabled && activeTopPopover === 'electric') {
        activeTopPopover = null;
        popoverElectric?.classList.remove('aberto');
      }
      if (lang !== currentLang) {
        currentLang = lang;
        applyLanguage();
      }
      syncSubsystemUI();
      atualizarDados();
      motor3D?.resumeLoop();
      setActivePage(currentPageIdx);
      redrawDyno();
    },
    deactivate() {
      explodedHandle?.clear();
      starterStartAt = 0;
      engineAudio.silence();
      if (engineSim.on) {
        engineSim.on = false;
        syncEnginePowerUI();
      }
      setViewAndPopover('engine', null);
      document.body.classList.remove('dyno-panel-visible', 'fine-tuner-page-open');
    },
    setLang(lang: AppLang) {
      if (lang !== currentLang) {
        currentLang = lang;
        applyLanguage();
      }
    },
    refreshStudioBg() {
      if (motor3D) {
        motor3D.rebuildEnv();
        const rightVis = dashboardMain ? !dashboardMain.classList.contains('dyno-hidden') : false;
        const rightCompact = dashboardMain ? dashboardMain.classList.contains('dyno-compact') : false;
        motor3D.setRightPanelVisible(rightVis, rightCompact);
      }
    },
    refreshPerfMode() {
      if (motor3D) {
        motor3D.resize();
        motor3D.rebuildScene();
        motor3D._needsRender = true;
      }
      redrawDyno();
    },
    isHybrid() {
      return hybridEnabled;
    },
    getSnapshot(): EngineSnapshot {
      const p = readEnginePayload();
      const isWankel = p.formato === 'WANKEL';
      const unitCc = (Math.PI / 4.0) * Math.pow(p.bore / 10.0, 2) * (p.stroke / 10.0);
      const litros = ((unitCc * (isWankel ? 1.308 : 1.0) * p.cilindros) / 1000.0).toFixed(2);
      const fmtTag = isWankel ? `WANKEL ${p.cilindros}R` : `${p.formato}${p.cilindros}`;
      const hybTag = hybridEnabled
        ? ` · ${p.hybrid_type} (+${Math.round(p.emotor_kw)}kW)`
        : '';
      return {
        mode: hybridEnabled ? 'hybrid' : 'ice',
        config: p,
        peak_power_kw: Math.round(engineSim.peakPowerKw || 0),
        peak_torque_nm: Math.round(engineSim.peakTorqueNm || 0),
        max_rpm: Math.round(p.max_rpm || 6500),
        summary: `${fmtTag} · ${litros} L · ${p.admissao}${hybTag}`,
      };
    },
    loadConfig(cfg: Record<string, unknown>) {
      if (!cfg || typeof cfg !== 'object') return;
      if (typeof cfg.hybrid_enabled === 'boolean') hybridEnabled = cfg.hybrid_enabled;
      if (selectFormato && cfg.formato) selectFormato.value = String(cfg.formato);
      syncCylinderOptionsForFormat();
      if (selectCilindros && cfg.cilindros !== undefined) {
        selectCilindros.value = String(cfg.cilindros);
      }
      syncCylinderOptionsForFormat();
      syncCycleAndValvetrainUI();

      const isWankel = selectFormato?.value === 'WANKEL';
      if (isWankel) {
        if (
          selectCamshaft &&
          cfg.camshaft &&
          WANKEL_PORTING_TYPES.includes(String(cfg.camshaft))
        ) {
          selectCamshaft.value = String(cfg.camshaft);
          savedWankelPorting = String(cfg.camshaft);
        }
        if (
          selectValveType &&
          cfg.valve_type &&
          WANKEL_APEX_SEALS.includes(String(cfg.valve_type))
        ) {
          selectValveType.value = String(cfg.valve_type);
          savedWankelApexSeals = String(cfg.valve_type);
        }
        if (selectValves && cfg.num_valvulas !== undefined) {
          const pStr = parseInt(String(cfg.num_valvulas), 10) === 6 ? '6' : '4';
          selectValves.value = pStr;
          savedWankelPorts = pStr;
        }
      } else {
        if (
          selectCamshaft &&
          cfg.camshaft &&
          FOUR_STROKE_CAMSHAFTS.includes(String(cfg.camshaft))
        ) {
          selectCamshaft.value = String(cfg.camshaft);
          saved4tCamshaft = String(cfg.camshaft);
        }
        if (
          selectValveType &&
          cfg.valve_type &&
          FOUR_STROKE_VALVE_TYPES.includes(String(cfg.valve_type))
        ) {
          selectValveType.value = String(cfg.valve_type);
          saved4tValveType = String(cfg.valve_type);
        }
        if (selectValves && cfg.num_valvulas !== undefined) {
          const vStr = parseInt(String(cfg.num_valvulas), 10) === 2 ? '2' : '4';
          selectValves.value = vStr;
          saved4tNumValves = vStr;
        }
      }

      if (inputBore && cfg.bore !== undefined) inputBore.value = String(cfg.bore);
      if (inputStroke && cfg.stroke !== undefined) inputStroke.value = String(cfg.stroke);
      if (inputCr && cfg.compression_ratio !== undefined) {
        inputCr.value = String(cfg.compression_ratio);
      }
      if (inputRpm && cfg.max_rpm !== undefined) inputRpm.value = String(cfg.max_rpm);
      if (selectCombustivel && cfg.combustivel) selectCombustivel.value = String(cfg.combustivel);
      if (selectFuelSystem) {
        const fsVal = cfg.fuel_system === 'Carburador' ? 'Carburador' : 'Injeção';
        savedGasFuelSystem = fsVal;
        selectFuelSystem.value = fsVal;
      }
      syncFuelSystemUI();
      if (selectVAngle && cfg.v_angle !== undefined) selectVAngle.value = String(cfg.v_angle);
      if (selectV8Sound && cfg.v8_sound !== undefined) selectV8Sound.value = String(cfg.v8_sound);
      if (selectMaterial && cfg.material) {
        const nextMat = cfg.material === 'Billet' ? 'Alumínio Billet' : String(cfg.material);
        selectMaterial.value = nextMat;
      }
      if (selectPistonMaterial && cfg.piston_material) {
        selectPistonMaterial.value = String(cfg.piston_material);
      }

      if (selectAdmissao && cfg.admissao) selectAdmissao.value = String(cfg.admissao);
      syncBoostControls(false);
      if (selectTurboConfig && cfg.turbo_config) {
        const cfgStr = String(cfg.turbo_config);
        const hasOpt = Array.from(selectTurboConfig.options).some(
          (o) => o.value === cfgStr && !o.disabled
        );
        if (hasOpt) selectTurboConfig.value = cfgStr;
      }
      if (selectIntakeType && cfg.intake_type) selectIntakeType.value = String(cfg.intake_type);
      if (selectIntakeMaterial && cfg.intake_material) {
        selectIntakeMaterial.value = String(cfg.intake_material);
      }
      if (selectRadiatorType && cfg.radiator_type) {
        selectRadiatorType.value = String(cfg.radiator_type);
      }
      if (selectBoostControl && cfg.boost_control) {
        const bcVal = String(cfg.boost_control);
        const hasBc = Array.from(selectBoostControl.options).some((o) => o.value === bcVal);
        if (hasBc) selectBoostControl.value = bcVal;
      } else if (selectBoostControl) {
        selectBoostControl.value =
          cfg.admissao === 'Supercompressor' ? 'bypass_sc' : 'blow_off';
      }
      if (inputTurboBoost && !inputTurboBoost.disabled && cfg.turbo_bar !== undefined) {
        inputTurboBoost.value = Number(cfg.turbo_bar).toFixed(1);
      }
      if (inputScBoost && !inputScBoost.disabled && cfg.sc_bar !== undefined) {
        inputScBoost.value = Number(cfg.sc_bar).toFixed(1);
      }

      if (selectFlywheel && cfg.flywheel) selectFlywheel.value = String(cfg.flywheel);
      if (selectDamper && cfg.damper) selectDamper.value = String(cfg.damper);
      if (inputDamperWeight && cfg.damper_weight !== undefined) {
        inputDamperWeight.value = String(cfg.damper_weight);
      }

      if (selectGearboxType && cfg.gearbox_type) selectGearboxType.value = String(cfg.gearbox_type);
      if (selectGearboxSpeeds && cfg.gearbox_speeds !== undefined) {
        selectGearboxSpeeds.value = String(cfg.gearbox_speeds);
      }
      const loadedGb = selectGearboxType ? selectGearboxType.value : 'Manual';
      const loadedSpds = selectGearboxSpeeds ? parseInt(selectGearboxSpeeds.value, 10) || 6 : 6;
      const loadedMaxG = getIceMaxGears(loadedGb, loadedSpds);
      lastGearCountForRatios = loadedMaxG;
      if (Array.isArray(cfg.gear_ratios) && cfg.gear_ratios.length > 0) {
        const numericRatios = cfg.gear_ratios.map(Number);
        customGearRatios = resolveGearRatios(loadedMaxG, numericRatios, false);
        hasCustomGearRatios = !areGearRatiosDefault(customGearRatios, loadedMaxG, false);
      } else {
        customGearRatios = getDefaultGearRatios(loadedMaxG, false);
        hasCustomGearRatios = false;
      }
      if (loadedGb !== 'E-CVT') {
        savedDiscreteRatios = [...customGearRatios];
      }
      if (cfg.clutch_type) {
        const loadedPairing = resolveClutchForGearbox(loadedGb, String(cfg.clutch_type));
        if (!loadedPairing.locked) savedManualClutch = loadedPairing.clutchType;
        if (selectClutchType) selectClutchType.value = loadedPairing.clutchType;
      }
      if (selectClutchCount && cfg.clutch_count !== undefined) {
        selectClutchCount.value = String(Math.max(3, Math.min(6, Math.round(Number(cfg.clutch_count) || 3))));
      }
      if (cfg.final_drive !== undefined) {
        const rawFd = Number(cfg.final_drive);
        const clampedFd = Math.max(
          2.0,
          Math.min(5.0, Math.round((Number.isFinite(rawFd) && rawFd > 0 ? rawFd : 3.73) * 100) / 100)
        );
        const fdStr = clampedFd.toFixed(2);
        if (inputFinalDrive) inputFinalDrive.value = fdStr;
        if (rangeFinalDrive) rangeFinalDrive.value = fdStr;
      }

      if (selectExhaustType && cfg.exhaust_type) selectExhaustType.value = String(cfg.exhaust_type);
      if (selectExhaustTips && cfg.exhaust_tips) selectExhaustTips.value = String(cfg.exhaust_tips);
      if (selectExhaustJunction && cfg.exhaust_junction) {
        if (EXHAUST_JUNCTION_FORMATS.includes(selectFormato ? selectFormato.value : 'I')) {
          savedDualExhaustJunction = String(cfg.exhaust_junction);
          selectExhaustJunction.value = String(cfg.exhaust_junction);
        }
      }
      if (cfg.exhaust_diameter !== undefined) {
        const clampedExh = Math.max(
          35,
          Math.min(140, Math.round(Number(cfg.exhaust_diameter) || 63))
        );
        if (inputExhaustDiameter) inputExhaustDiameter.value = String(clampedExh);
        if (rangeExhaustDiameter) rangeExhaustDiameter.value = String(clampedExh);
      }

      if (selectHybridType && cfg.hybrid_type) selectHybridType.value = String(cfg.hybrid_type);
      if (selectEmotorArch && cfg.emotor_arch) selectEmotorArch.value = String(cfg.emotor_arch);
      if (inputEmotorKw && cfg.emotor_kw !== undefined) {
        inputEmotorKw.value = String(cfg.emotor_kw);
      }
      if (selectEmotorWinding && cfg.emotor_winding) {
        selectEmotorWinding.value = String(cfg.emotor_winding);
      }
      if (selectEmotorCooling && cfg.emotor_cooling) {
        selectEmotorCooling.value = String(cfg.emotor_cooling);
      }
      if (selectInverterType && cfg.inverter_type) {
        selectInverterType.value = String(cfg.inverter_type);
      }
      if (selectHvVoltage && cfg.hv_voltage !== undefined) {
        selectHvVoltage.value = String(cfg.hv_voltage);
      }
      if (selectBatteryArch && cfg.battery_arch) {
        selectBatteryArch.value = String(cfg.battery_arch);
      }
      if (selectBatteryChem && cfg.battery_chem) {
        selectBatteryChem.value = String(cfg.battery_chem);
      }
      if (selectCellFormat && cfg.cell_format) selectCellFormat.value = String(cfg.cell_format);
      if (inputBatteryKwh && cfg.battery_kwh !== undefined) {
        inputBatteryKwh.value = String(cfg.battery_kwh);
      }
      if (selectHybridMode && cfg.hybrid_mode) selectHybridMode.value = String(cfg.hybrid_mode);

      syncSubsystemUI();
      atualizarDados();
      redrawDyno();
    },
    getFineTunerData() {
      const cfg = lastParams || readEnginePayload();
      return {
        peakPowerKw: Math.round(engineSim.peakPowerKw || 0),
        peakTorqueNm: Math.round(engineSim.peakTorqueNm || 0),
        maxRpm: Math.round(cfg.max_rpm || 6500),
        config: cfg,
        hasAlert: Boolean(rpmAlertaMsg && rpmAlertaMsg.classList.contains('ativo')),
        viewer: motor3D,
      };
    },
    applyPartialConfig(patch: Partial<IceConfig>) {
      const merged = { ...(lastParams || readEnginePayload()), ...patch };
      this.loadConfig(merged as unknown as Record<string, unknown>);
    },
    setPage(pageIdx: number) {
      setActivePage(pageIdx);
    },
    getPage() {
      return currentPageIdx;
    },
  };
}
