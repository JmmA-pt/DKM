import { engineAudio } from '../audio/engineAudio';
import { bindDynoCanvasHover, drawDynoChart, triggerDynoDrawIn } from '../charts/dynoChart';
import { EvMotor3DViewer } from '../graphics/evViewer';
import { EV_I18N } from '../i18n/ev';
import {
  computeGearShiftRpm,
  formatGearLabel,
  getDefaultGearRatios,
  getEvGearboxBehavior,
  getEvMaxGears,
  getGearLoadMultiplier,
  getRevUpLimit,
  getRevUpLoad,
  getOutputDriveScale,
  resolveGearRatios,
} from '../physics/gearboxSim';
import { createGearRatioControls } from './gearRatioControls';
import {
  computeEvDyno,
  computeIdealRotorKg,
  computeRotorMassStats,
  evaluateEvLimits,
  TOPOLOGY_UNIT_COUNTS,
} from '../physics/evPhysics';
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
  EngineSnapshot,
  EvConfig,
  EvEngineSim,
  EvViewMode,
} from '../types/powertrain';
import { triggerEngineStartPulse, updateRpmRedlineVisual } from './redlineVisual';
import { createTachometerGauge } from './tachometerGauge';
import { bindExplodedAndHoverControls, type ExplodedInspectHandle } from './partInspect';

export interface EvController extends ActiveModeController {
  activate(lang: AppLang): void;
  getFineTunerData(): {
    peakPowerKw: number;
    peakTorqueNm: number;
    maxRpm: number;
    config: EvConfig;
    effPct: number;
    hasAlert: boolean;
    viewer: EvMotor3DViewer | null;
  };
  applyPartialConfig(patch: Partial<EvConfig>): void;
  setPage(pageIdx: number): void;
  getPage(): number;
}

export function createEvController(
  onShowLauncher: () => void,
  onOpenGarage: () => void,
  onStateUpdated?: () => void
): EvController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const selectTopology = byId<HTMLSelectElement>('ev-select-topology');
  const selectMotorType = byId<HTMLSelectElement>('ev-select-motor-type');
  const inputStatorDiam = byId<HTMLInputElement>('ev-input-stator-diam');
  const inputStackLen = byId<HTMLInputElement>('ev-input-stack-len');
  const selectPoles = byId<HTMLSelectElement>('ev-select-poles');
  const selectWinding = byId<HTMLSelectElement>('ev-select-winding');
  const selectHousingMat = byId<HTMLSelectElement>('ev-select-housing-mat');

  const selectRotorType = byId<HTMLSelectElement>('ev-select-rotor-type');
  const selectCooling = byId<HTMLSelectElement>('ev-select-cooling');
  const selectBearingType = byId<HTMLSelectElement>('ev-select-bearing-type');
  const selectFieldWeakening = byId<HTMLSelectElement>('ev-select-field-weakening');
  const selectRegenMode = byId<HTMLSelectElement>('ev-select-regen-mode');
  const inputRotorMass = byId<HTMLInputElement>('ev-input-rotor-mass');
  const btnRotorIdeal = byId<HTMLButtonElement>('ev-btn-rotor-ideal');

  const selectVoltage = byId<HTMLSelectElement>('ev-select-voltage');
  const selectInverter = byId<HTMLSelectElement>('ev-select-inverter');
  const inputCurrentLimit = byId<HTMLInputElement>('ev-input-current-limit');
  const selectBatteryChem = byId<HTMLSelectElement>('ev-select-battery-chem');
  const inputBatteryKwh = byId<HTMLInputElement>('ev-input-battery-kwh');
  const selectDriveMode = byId<HTMLSelectElement>('ev-select-drive-mode');
  const inputRpm = byId<HTMLInputElement>('ev-input-rpm');

  const motorNumUnits = byId<HTMLElement>('ev-motor-num-units');
  const motor3dSpec = byId<HTMLElement>('ev-motor-3d-spec');

  const btnBackLauncher = byId<HTMLButtonElement>('ev-btn-back-launcher');
  const btnTopEngine = byId<HTMLButtonElement>('ev-btn-top-engine');
  const btnTopGearbox = byId<HTMLButtonElement>('ev-btn-top-gearbox');
  const btnTopBattery = byId<HTMLButtonElement>('ev-btn-top-battery');
  const btnTopAll = byId<HTMLButtonElement>('ev-btn-top-all');
  const popoverGearbox = byId<HTMLElement>('ev-popover-gearbox');
  const btnCloseGearbox = byId<HTMLButtonElement>('ev-btn-close-gearbox');
  const btnGbBackEngine = byId<HTMLButtonElement>('ev-btn-gb-back-engine');
  const selectGearboxType = byId<HTMLSelectElement>('ev-select-gearbox-type');
  const selectGearboxSpeeds = byId<HTMLSelectElement>('ev-select-gearbox-speeds');
  const selectDiffType = byId<HTMLSelectElement>('ev-select-diff-type');
  const selectFinalDrive = byId<HTMLSelectElement>('ev-select-final-drive');
  const gearRatiosSection = byId<HTMLElement>('ev-gear-ratios-section');
  const gearRatiosList = byId<HTMLElement>('ev-gear-ratios-list');
  const btnGearRatiosReset = byId<HTMLButtonElement>('ev-btn-gear-ratios-reset');
  const gearboxSummaryInfo = byId<HTMLElement>('ev-gearbox-summary-info');

  const popoverBattery = byId<HTMLElement>('ev-popover-battery');
  const btnCloseBattery = byId<HTMLButtonElement>('ev-btn-close-battery');
  const btnBatBackEngine = byId<HTMLButtonElement>('ev-btn-bat-back-engine');
  const selectCellFormat = byId<HTMLSelectElement>('ev-select-cell-format');
  const selectPackArch = byId<HTMLSelectElement>('ev-select-pack-arch');
  const batterySummaryInfo = byId<HTMLElement>('ev-battery-summary-info');

  const rpmAlertaMsg = byId<HTMLElement>('ev-rpm-alerta-msg');
  const btnEnginePower = byId<HTMLButtonElement>('ev-btn-engine-power');
  const btnEnginePowerLabel = byId<HTMLElement>('ev-btn-engine-power-label');
  const throttleControlWrap = byId<HTMLElement>('ev-throttle-control-wrap');
  const rangeThrottle = byId<HTMLInputElement>('ev-range-throttle');
  const throttlePctValue = byId<HTMLElement>('ev-throttle-pct-value');
  const btnSlowMo = byId<HTMLButtonElement>('ev-btn-slow-mo');
  const btnSlowMoLabel = byId<HTMLElement>('ev-btn-slow-mo-label');
  const btnCutaway = byId<HTMLButtonElement>('ev-btn-3d-cutaway');
  const btnExploded = byId<HTMLButtonElement>('ev-btn-3d-exploded');
  const btnAutoRotate3D = byId<HTMLButtonElement>('ev-btn-3d-autorotate');
  const btnReset3D = byId<HTMLButtonElement>('ev-btn-3d-reset');
  const telemetryRpmPill = byId<HTMLElement>('ev-telemetry-rpm-pill');
  const lblTelRpm = byId<HTMLElement>('ev-lbl-tel-rpm');
  const liveRpmValue = byId<HTMLElement>('ev-live-rpm-value');
  const telemetryGearPill = byId<HTMLElement>('ev-telemetry-gear-pill');
  const btnGearDown = byId<HTMLButtonElement>('ev-btn-gear-down');
  const btnGearUp = byId<HTMLButtonElement>('ev-btn-gear-up');
  const liveGearValue = byId<HTMLElement>('ev-live-gear-value');
  const dynoCanvas = byId<HTMLCanvasElement>('ev-dyno-canvas');
  const dynoPeakBadge = byId<HTMLElement>('ev-dyno-peak-badge');
  const dynoLiveReadout = byId<HTMLElement>('ev-dyno-live-readout');
  const btnUnitToggle = byId<HTMLButtonElement>('ev-btn-unit-toggle');
  const tachGauge = createTachometerGauge(telemetryRpmPill);
  const dashboardMain = byId<HTMLElement>('ev-dashboard-main');
  const widgetDyno = byId<HTMLElement>('ev-widget-dyno');
  const cfgPageTitle = byId<HTMLElement>('ev-cfg-page-title');
  const btnPagePrev = byId<HTMLButtonElement>('ev-btn-page-prev');
  const btnPageNext = byId<HTMLButtonElement>('ev-btn-page-next');
  const dynoEstPowerVal = byId<HTMLElement>('ev-dyno-est-power-val');
  const dynoEstTorqueVal = byId<HTMLElement>('ev-dyno-est-torque-val');
  const dynoEstPowerRpm = byId<HTMLElement>('ev-dyno-est-power-rpm');
  const dynoEstTorqueRpm = byId<HTMLElement>('ev-dyno-est-torque-rpm');
  const sumArchVal = byId<HTMLElement>('ev-sum-arch-val');
  const sumArchSub = byId<HTMLElement>('ev-sum-arch-sub');
  const sumDispVal = byId<HTMLElement>('ev-sum-disp-val');
  const sumGeoSub = byId<HTMLElement>('ev-sum-geo-sub');
  const sumAdmVal = byId<HTMLElement>('ev-sum-adm-val');
  const sumAdmSub = byId<HTMLElement>('ev-sum-adm-sub');
  const sumBuildVal = byId<HTMLElement>('ev-sum-build-val');
  const sumBuildSub = byId<HTMLElement>('ev-sum-build-sub');
  const dynoLegendPower = byId<HTMLElement>('ev-dyno-legend-power');
  const dynoLegendTorque = byId<HTMLElement>('ev-dyno-legend-torque');
  const btnEvGarage = byId<HTMLButtonElement>('ev-btn-garage');

  let savedRotorForPmsm = 'Neodímio N52 (V-Shape)';
  let viewMode: EvViewMode = 'engine';
  let activeTopPopover: 'gearbox' | 'battery' | null = null;
  let currentPageIdx = 0;
  let currentLang: AppLang = 'pt';
  let lastParams: EvConfig | null = null;
  let shiftCutUntil = 0;
  let lastManualShiftAt = 0;
  let customGearRatios: number[] = getDefaultGearRatios(1, true);
  let lastGearCountForRatios = 1;

  const engineSim: EvEngineSim = {
    on: false,
    throttlePct: 0,
    spaceHeld: false,
    preSpaceThrottlePct: 0,
    currentRpm: 0,
    idleRpm: 0,
    maxRpm: 16000,
    inertiaFactor: 1.0,
    rotInertia: 0.14,
    slowMo: 1,
    currentGear: 1,
    maxGears: 1,
    shiftFlashUntil: 0,
    unitMode: 'metric',
    dynoPoints: [],
    peakPowerKw: 402,
    peakPowerRpm: 10500,
    peakTorqueNm: 535,
    peakTorqueRpm: 0,
    baseRpm: 7200,
    effPct: 95.4,
    regenKw: 180,
    rotorIdealKg: 14.5,
    isRegening: false,
    hoverRpm: null,
  };

  const dynoChartOpts = { zeroStartsAtZero: false, sidePadding: 42 };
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

  function readEnginePayload(): EvConfig {
    const rawDiam = parseFloat(inputStatorDiam ? inputStatorDiam.value : '240');
    const rawStack = parseFloat(inputStackLen ? inputStackLen.value : '165');
    const rawRpm = parseInt(inputRpm ? inputRpm.value : '16000', 10);
    const rawCurr = parseFloat(inputCurrentLimit ? inputCurrentLimit.value : '650');
    const rawKwh = parseFloat(inputBatteryKwh ? inputBatteryKwh.value : '85');
    const rawRotorMass = parseFloat(inputRotorMass ? inputRotorMass.value : '14.5');

    const gbType = selectGearboxType ? selectGearboxType.value : 'Redutor 1V Direto';
    let gbSpeeds = '1';
    if (gbType === 'E-CVT Planetária') gbSpeeds = 'Contínua';
    else if (gbType === 'Caixa EV 2V') gbSpeeds = '2';

    return {
      topology: selectTopology ? selectTopology.value : 'Single',
      motor_type: selectMotorType ? selectMotorType.value : 'PMSM',
      stator_diam:
        Number.isFinite(rawDiam) && rawDiam > 0
          ? Math.max(120, Math.min(1000, rawDiam))
          : 240,
      stack_len:
        Number.isFinite(rawStack) && rawStack > 0
          ? Math.max(50, Math.min(1000, rawStack))
          : 165,
      poles: selectPoles ? parseInt(selectPoles.value, 10) || 8 : 8,
      winding: selectWinding ? selectWinding.value : 'Hairpin Cobre',
      housing_mat: selectHousingMat ? selectHousingMat.value : 'Alumínio Fundido',
      rotor_type: selectRotorType ? selectRotorType.value : 'Neodímio N52 (V-Shape)',
      cooling: selectCooling ? selectCooling.value : 'Glicol (Camisa Água)',
      bearing_type: selectBearingType ? selectBearingType.value : 'Aço Padrão',
      field_weakening: selectFieldWeakening ? selectFieldWeakening.value : 'Equilibrado',
      regen_mode: selectRegenMode ? selectRegenMode.value : 'One-Pedal Alta (180 kW)',
      rotor_mass:
        Number.isFinite(rawRotorMass) && rawRotorMass > 0
          ? Math.max(1.0, Math.min(500.0, rawRotorMass))
          : 14.5,
      voltage: selectVoltage ? parseInt(selectVoltage.value, 10) || 800 : 800,
      inverter: selectInverter ? selectInverter.value : 'SiC Dual',
      current_limit:
        Number.isFinite(rawCurr) && rawCurr > 0
          ? Math.max(100, Math.min(2400, rawCurr))
          : 650,
      battery_chem: selectBatteryChem ? selectBatteryChem.value : 'NMC 811',
      battery_kwh:
        Number.isFinite(rawKwh) && rawKwh > 0 ? Math.max(20, Math.min(250, rawKwh)) : 85,
      cell_format: selectCellFormat ? selectCellFormat.value : 'Prismática',
      pack_arch: selectPackArch ? selectPackArch.value : 'Skateboard (Piso)',
      drive_mode: selectDriveMode ? selectDriveMode.value : 'Normal',
      max_rpm:
        Number.isFinite(rawRpm) && rawRpm > 0
          ? Math.max(3000, Math.min(100000, rawRpm))
          : 16000,
      gearbox_type: gbType,
      gearbox_speeds: gbSpeeds,
      gear_ratios: [...customGearRatios],
      diff_type: selectDiffType ? selectDiffType.value : 'Diferencial Aberto',
      final_drive: selectFinalDrive ? parseFloat(selectFinalDrive.value) || 9.73 : 9.73,
    };
  }

  function syncGearboxTelemetry(now = performance.now()) {
    const p = lastParams || readEnginePayload();
    const isContinuous = p.gearbox_type === 'E-CVT Planetária' || p.gearbox_speeds === 'Contínua';
    engineSim.maxGears = getEvMaxGears(p.gearbox_type, p.gearbox_speeds);
    const isSingleSpeed = engineSim.maxGears <= 1;
    if (isSingleSpeed && engineSim.currentGear !== 1) {
      engineSim.currentGear = 1;
    } else if (engineSim.currentGear > engineSim.maxGears) {
      engineSim.currentGear = engineSim.maxGears;
    }
    if (liveGearValue) {
      liveGearValue.textContent = formatGearLabel(
        engineSim.currentGear,
        engineSim.maxGears,
        isContinuous
      );
      liveGearValue.classList.toggle('is-neutral', engineSim.currentGear === 0);
      liveGearValue.classList.toggle('gear-shifting', now < engineSim.shiftFlashUntil);
    }
    if (btnGearDown) btnGearDown.disabled = isSingleSpeed || engineSim.currentGear <= 0;
    if (btnGearUp) btnGearUp.disabled = isSingleSpeed || engineSim.currentGear >= engineSim.maxGears;
  }

  function shiftGear(delta: number, isManual = true) {
    const p = lastParams || readEnginePayload();
    const behavior = getEvGearboxBehavior(p.gearbox_type, p.diff_type, p.final_drive);
    engineSim.maxGears = getEvMaxGears(p.gearbox_type, p.gearbox_speeds);
    if (engineSim.maxGears <= 1) {
      engineSim.currentGear = 1;
      syncGearboxTelemetry();
      return;
    }
    const prevGear = engineSim.currentGear;
    const nextGear = Math.max(0, Math.min(engineSim.maxGears, prevGear + delta));
    if (nextGear === prevGear) return;

    const nowMs = performance.now();
    if (isManual) lastManualShiftAt = nowMs;

    if (engineSim.on || engineSim.currentRpm > 20) {
      engineSim.currentRpm = computeGearShiftRpm({
        currentRpm: engineSim.currentRpm,
        idleRpm: engineSim.idleRpm,
        maxRpm: engineSim.maxRpm,
        prevGear,
        nextGear,
        maxGears: engineSim.maxGears,
        isEv: true,
        revMatchStrength: behavior.revMatchStrength,
        customRatios: customGearRatios,
      });
      if (engineSim.on && behavior.shiftCutMs > 0) {
        shiftCutUntil = nowMs + behavior.shiftCutMs;
      }
      engineAudio.unlock();
      engineAudio.playGearShift(nextGear > prevGear, behavior.shiftStyle);
    }
    engineSim.currentGear = nextGear;
    engineSim.shiftFlashUntil = nowMs + 180;
    syncGearboxTelemetry(nowMs);
  }

  function tickSimulation(dt: number, now: number) {
    const pNow = lastParams || readEnginePayload();
    const evBehavior = getEvGearboxBehavior(pNow.gearbox_type, pNow.diff_type, pNow.final_drive);
    const gearLoad = getGearLoadMultiplier(
      engineSim.currentGear,
      engineSim.maxGears,
      true,
      evBehavior,
      customGearRatios
    );
    const inertiaMult = Math.max(0.28, Math.min(20.0, (engineSim.inertiaFactor || 1.0) * gearLoad));
    const invInertia = 1.0 / inertiaMult;
    const regenMode = selectRegenMode ? selectRegenMode.value : 'One-Pedal Alta (180 kW)';
    const regenDecelMult =
      (
        {
          Desligada: 0.38,
          'Standard (50 kW)': 0.85,
          'One-Pedal Alta (180 kW)': 1.25,
          'Track Regen (Max)': 1.65,
        } as Record<string, number>
      )[regenMode] || 1.0;

    if (!engineSim.on) {
      shiftCutUntil = 0;
      if (engineSim.throttlePct !== 0 || engineSim.spaceHeld) {
        engineSim.spaceHeld = false;
        engineSim.preSpaceThrottlePct = 0;
        setThrottlePercent(0);
      }
      engineSim.isRegening = false;
      const offDrop =
        engineSim.currentRpm * Math.min(1, dt * 1.8 * invInertia) + dt * 210 * invInertia;
      engineSim.currentRpm = Math.max(0, engineSim.currentRpm - offDrop);
      if (engineSim.currentRpm < 15) engineSim.currentRpm = 0;
    } else {
      const rawThr = Math.max(0, Math.min(1, (engineSim.throttlePct || 0) / 100));
      const inShiftCut = now < shiftCutUntil;
      const thr = inShiftCut ? rawThr * 0.25 : rawThr;
      const maxR = Math.max(3000, engineSim.maxRpm || 16000);
      const targetRpm = evBehavior.isContinuous && engineSim.currentGear >= 1
        ? maxR * (0.28 + 0.68 * Math.pow(thr, 0.72))
        : maxR * Math.pow(thr, 0.85);
      if (thr <= 0.005) {
        if (engineSim.currentRpm > 40) {
          const coastDrop =
            engineSim.currentRpm * Math.min(1, dt * 1.45 * regenDecelMult * invInertia) +
            dt * (220 * regenDecelMult) * invInertia;
          engineSim.currentRpm = Math.max(0, engineSim.currentRpm - coastDrop);
          engineSim.isRegening = regenMode !== 'Desligada' && engineSim.currentRpm > 80;
        } else {
          engineSim.currentRpm = 0;
          engineSim.isRegening = false;
        }
      } else if (engineSim.currentRpm < targetRpm) {
        engineSim.isRegening = false;
        const inst = sampleDynoAtRpm(
          engineSim.dynoPoints,
          Math.max(0, engineSim.currentRpm),
          false
        );
        const inNeutral = engineSim.currentGear <= 0;
        const rotJ = Math.max(inNeutral ? 0.01 : 0.04, (engineSim.rotInertia || 0.14 * inertiaMult) * getRevUpLoad(engineSim.currentGear, gearLoad));
        const rawDrive = (inst.torqueNm * 2.55 + inst.powerKw * 3.25) / rotJ;
        const thrGain = 0.2 + 0.8 * thr;
        const climbRate =
          Math.max(120, Math.min(getRevUpLimit(engineSim.currentGear, maxR, Math.max(34000, maxR * 0.75)), rawDrive)) * thrGain;
        const gap = targetRpm - engineSim.currentRpm;
        const rawStep = Math.min(gap, climbRate * dt);
        const step = thr >= 0.98 ? rawStep : Math.min(rawStep, gap * Math.min(1, dt * (inNeutral ? 25 : 11.5)));
        engineSim.currentRpm += step;
      } else if (engineSim.currentRpm > targetRpm) {
        const decelDrop =
          (engineSim.currentRpm - targetRpm) *
            Math.min(1, dt * 1.25 * regenDecelMult * invInertia) +
          dt * (180 * regenDecelMult) * invInertia;
        engineSim.currentRpm = Math.max(targetRpm, engineSim.currentRpm - decelDrop);
        engineSim.isRegening = regenMode !== 'Desligada' && engineSim.currentRpm - targetRpm > 90;
      } else {
        engineSim.isRegening = false;
      }
      if (thr >= 0.98 && engineSim.currentRpm >= maxR * 0.992) {
        engineSim.currentRpm = maxR * (0.992 + 0.008 * Math.sin(now * 0.032));
      }

      // 2-speed EV automatic upshift/downshift when using Caixa EV 2V (Q/E overrides for 1.25s)
      if (
        !inShiftCut &&
        evBehavior.autoShiftMode === 'redline' &&
        engineSim.maxGears === 2 &&
        engineSim.currentGear >= 1 &&
        now - lastManualShiftAt > 1250
      ) {
        if (rawThr >= 0.35 && engineSim.currentGear === 1 && engineSim.currentRpm >= maxR * 0.58) {
          shiftGear(1, false);
        } else if (engineSim.currentGear === 2 && engineSim.currentRpm <= maxR * 0.28) {
          shiftGear(-1, false);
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
      const lt = EV_I18N[currentLang];
      let nextReadout = '';
      if (!engineSim.on && engineSim.currentRpm < 20) {
        if (engineSim.hoverRpm !== null) {
          const hs = sampleDynoAtRpm(engineSim.dynoPoints, engineSim.hoverRpm, false);
          nextReadout = `${lt.cursorPrefix}: ${Math.round(engineSim.hoverRpm)} RPM · ${fmtP(hs.powerKw)} · ${fmtT(hs.torqueNm)}`;
        } else {
          nextReadout = lt.engineOff;
        }
      } else if (engineSim.on && engineSim.currentRpm < 20 && engineSim.hoverRpm === null) {
        nextReadout = lt.standbyReady;
      } else {
        const refRpm = engineSim.hoverRpm !== null ? engineSim.hoverRpm : engineSim.currentRpm;
        const s = sampleDynoAtRpm(engineSim.dynoPoints, refRpm, false);
        const regTag = engineSim.isRegening ? ` · ${lt.regenWord}` : '';
        nextReadout = `${Math.round(refRpm)} RPM · ${fmtP(s.powerKw)} · ${fmtT(s.torqueNm)}${regTag}`;
      }
      if (dynoLiveReadout.textContent !== nextReadout) dynoLiveReadout.textContent = nextReadout;
    }

    if (dynoVisible && (engineSim.currentRpm > 5 || engineSim.on)) {
      const rpmThresh = appState.isPerfEnabled() ? 5 : 2;
      if (Math.abs(engineSim.currentRpm - (motor3D?._lastDynoRpm ?? -999)) > rpmThresh) {
        if (motor3D) motor3D._lastDynoRpm = engineSim.currentRpm;
        redrawDyno();
      }
    }

    engineAudio.updateEv(lastParams || readEnginePayload(), engineSim);
  }

  const motorCanvas = byId<HTMLCanvasElement>('ev-motor-3d-canvas');
  const motor3D = motorCanvas
    ? new EvMotor3DViewer(motorCanvas, {
        isActiveMode: () => appState.activePowertrainMode === 'electric',
        isOn: () => engineSim.on,
        isRegening: () => engineSim.isRegening,
        getCurrentRpm: () => engineSim.currentRpm,
        getThrottlePct: () => engineSim.throttlePct,
        getMaxRpm: () => engineSim.maxRpm,
        getSlowMo: () => engineSim.slowMo,
        getOutputDriveScale: () => {
          const p = lastParams || readEnginePayload();
          const b = getEvGearboxBehavior(p.gearbox_type, p.diff_type, p.final_drive);
          const cvtFrac = b.isContinuous
            ? Math.max(0, engineSim.currentRpm / Math.max(1, engineSim.maxRpm))
            : 0;
          return getOutputDriveScale(
            engineSim.currentGear,
            engineSim.maxGears,
            true,
            b.finalDriveLoadFactor,
            cvtFrac,
            customGearRatios
          );
        },
        getCurrentGear: () => engineSim.currentGear,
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
    if (dynoEstPowerRpm) dynoEstPowerRpm.textContent = `@ ${engineSim.peakPowerRpm} RPM`;
    if (dynoEstTorqueRpm) {
      const topPlateau = Math.max(
        engineSim.peakTorqueRpm,
        engineSim.baseRpm || engineSim.peakTorqueRpm
      );
      dynoEstTorqueRpm.textContent = `@ 0–${topPlateau} RPM`;
    }
    if (dynoPeakBadge) dynoPeakBadge.textContent = `${pStr} · ${tStr}`;
    const t = EV_I18N[currentLang];
    if (dynoLegendPower) {
      dynoLegendPower.textContent = `${t.powerWord} (${powerUnitLabel(engineSim.unitMode)})`;
    }
    if (dynoLegendTorque) {
      dynoLegendTorque.textContent = `${t.torqueWord} (${torqueUnitLabel(engineSim.unitMode)})`;
    }

    if (dynoLiveReadout) {
      if (!engineSim.on && engineSim.currentRpm < 20) {
        if (engineSim.hoverRpm !== null) {
          const s = sampleDynoAtRpm(engineSim.dynoPoints, engineSim.hoverRpm, false);
          dynoLiveReadout.textContent = `${t.cursorPrefix}: ${Math.round(engineSim.hoverRpm)} RPM · ${fmtP(s.powerKw)} · ${fmtT(s.torqueNm)}`;
        } else {
          dynoLiveReadout.textContent = t.engineOff;
        }
      } else if (engineSim.on && engineSim.currentRpm < 20 && engineSim.hoverRpm === null) {
        dynoLiveReadout.textContent = t.standbyReady;
      } else {
        const refRpm = engineSim.hoverRpm !== null ? engineSim.hoverRpm : engineSim.currentRpm;
        const s = sampleDynoAtRpm(engineSim.dynoPoints, refRpm, false);
        dynoLiveReadout.textContent = `${Math.round(refRpm)} RPM · ${fmtP(s.powerKw)} · ${fmtT(s.torqueNm)}`;
      }
    }
    tachGauge.update(engineSim.currentRpm, engineSim.maxRpm, engineSim.on);
    redrawDyno();
  }

  function syncMotorAndRotorUI(motorChanged = false) {
    if (!selectMotorType || !selectRotorType) return;
    const mType = selectMotorType.value || 'PMSM';
    if (motorChanged) {
      if (mType === 'Induction AC') {
        selectRotorType.value = 'Gaiola de Cobre';
      } else if (mType === 'SynRM') {
        selectRotorType.value = 'Rotor Bobinado (EESM)';
      } else if (mType === 'Axial Flux') {
        selectRotorType.value =
          savedRotorForPmsm === 'Gaiola de Cobre' ||
          savedRotorForPmsm === 'Rotor Bobinado (EESM)'
            ? 'Halbach Array'
            : savedRotorForPmsm;
      } else {
        selectRotorType.value =
          savedRotorForPmsm &&
          savedRotorForPmsm !== 'Gaiola de Cobre' &&
          savedRotorForPmsm !== 'Rotor Bobinado (EESM)'
            ? savedRotorForPmsm
            : 'Neodímio N52 (V-Shape)';
      }
    } else if (mType === 'PMSM' || mType === 'Axial Flux') {
      if (
        selectRotorType.value !== 'Gaiola de Cobre' &&
        selectRotorType.value !== 'Rotor Bobinado (EESM)'
      ) {
        savedRotorForPmsm = selectRotorType.value;
      }
    }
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
    const t = EV_I18N[currentLang];
    const isLast = clamped === 4;
    const isFineTunerPage = clamped === 4;
    const showDyno = clamped === 2 || clamped === 3;
    const showRightCol = showDyno || isFineTunerPage;
    const isCompactRight = clamped === 2 || isFineTunerPage;
    for (let i = 0; i < 5; i++) {
      const pg = byId(`ev-cfg-page-${i}`);
      const dot = byId(`ev-page-dot-${i}`);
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
    if (appState.activePowertrainMode === 'electric') {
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

  function syncRotorSuggestionUI(params?: EvConfig) {
    const p = params || readEnginePayload();
    const stats = computeRotorMassStats(p);
    engineSim.rotorIdealKg = stats.idealKg;
    if (!btnRotorIdeal) return;
    const t = EV_I18N[currentLang];
    const motorTag = `${p.motor_type} · Ø${Math.round(p.stator_diam)}×${Math.round(p.stack_len)}mm`;
    const statusTxt =
      stats.status === 'ok'
        ? t.rotorStatusOk
        : stats.mRatio < 0.72
          ? t.rotorStatusLight
          : t.rotorStatusHeavy;
    const idealStr = stats.idealKg.toFixed(1);
    btnRotorIdeal.textContent = `${t.rotorIdealPrefix}: ${idealStr} kg`;
    btnRotorIdeal.title = t.rotorIdealTitle(motorTag, idealStr, statusTxt);
    btnRotorIdeal.dataset.idealKg = idealStr;
    btnRotorIdeal.classList.remove('warn', 'alert');
    if (stats.status === 'warn' || stats.status === 'alert') {
      btnRotorIdeal.classList.add(stats.status);
    }
  }

  function computeDynoData(params: EvConfig) {
    const res = computeEvDyno(params);
    engineSim.rotorIdealKg = res.rotorIdealKg;
    engineSim.inertiaFactor = res.inertiaFactor;
    engineSim.rotInertia = res.rotInertia;
    engineSim.maxRpm = res.maxRpm;
    engineSim.idleRpm = 0;
    engineSim.dynoPoints = res.points;
    engineSim.peakPowerKw = res.peakPowerKw;
    engineSim.peakPowerRpm = res.peakPowerRpm;
    engineSim.peakTorqueNm = res.peakTorqueNm;
    engineSim.peakTorqueRpm = res.peakTorqueRpm;
    engineSim.baseRpm = res.baseRpm;
    engineSim.effPct = res.effPct;
    engineSim.regenKw = res.regenKw;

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
    const t = EV_I18N[currentLang];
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
      engineSim.isRegening = false;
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
    const t = EV_I18N[currentLang];
    const units = TOPOLOGY_UNIT_COUNTS[p.topology] || 1;
    const invShort = (t.inverterShort as Record<string, string>)[p.inverter] || p.inverter;
    const windShort = (t.windingShort as Record<string, string>)[p.winding] || p.winding;
    const rotorShort = (t.rotorShort as Record<string, string>)[p.rotor_type] || p.rotor_type;
    const coolShort = (t.coolingShort as Record<string, string>)[p.cooling] || p.cooling;
    const regenShort = (t.regenShort as Record<string, string>)[p.regen_mode] || p.regen_mode;
    const houseLabel = (t.housingOpts as Record<string, string>)[p.housing_mat] || p.housing_mat;

    syncRotorSuggestionUI(p);
    computeDynoData(p);

    if (motorNumUnits) motorNumUnits.textContent = String(units);
    if (motor3dSpec) {
      motor3dSpec.textContent = `${p.poles}P · Ø${Math.round(p.stator_diam)}×${Math.round(p.stack_len)} mm · ${Math.round(engineSim.peakPowerKw)} kW`;
    }

    if (sumArchVal) sumArchVal.textContent = `${p.topology} · ${p.motor_type} · ${p.poles}P`;
    if (sumArchSub) sumArchSub.textContent = `${p.voltage} V · ${t.invWord} ${invShort} · ${windShort}`;
    if (sumDispVal) {
      sumDispVal.textContent = `Ø${Math.round(p.stator_diam)}×${Math.round(p.stack_len)} mm`;
    }
    if (sumGeoSub) {
      sumGeoSub.textContent = `${p.max_rpm} RPM · ${t.reducerWord} ${p.final_drive.toFixed(2)}:1`;
    }
    const fmtShort =
      (t.cellFormatShort as Record<string, string>)[p.cell_format] || p.cell_format;
    if (sumAdmVal) {
      sumAdmVal.textContent = `${Math.round(p.battery_kwh)} kWh · ${p.battery_chem} (${fmtShort})`;
    }
    if (sumAdmSub) {
      sumAdmSub.textContent = `${t.effWord} ${engineSim.effPct.toFixed(1)}% · ${t.regenWord} ${regenShort}`;
    }
    if (sumBuildVal) sumBuildVal.textContent = houseLabel;
    if (sumBuildSub) {
      sumBuildSub.textContent = `${t.rotorWord}: ${rotorShort} · ${coolShort} · ${Math.round(p.current_limit)} A`;
    }

    if (motor3D) {
      motor3D.setConfig({
        topology: p.topology,
        motorType: p.motor_type,
        statorDiam: p.stator_diam,
        stackLen: p.stack_len,
        poles: p.poles,
        winding: p.winding,
        housingMat: p.housing_mat,
        rotorType: p.rotor_type,
        cooling: p.cooling,
        bearingType: p.bearing_type,
        fieldWeakening: p.field_weakening,
        regenMode: p.regen_mode,
        rotorMass: p.rotor_mass,
        voltage: p.voltage,
        inverter: p.inverter,
        currentLimit: p.current_limit,
        batteryChem: p.battery_chem,
        batteryKwh: p.battery_kwh,
        cellFormat: p.cell_format,
        packArch: p.pack_arch,
        driveMode: p.drive_mode,
        maxRpm: p.max_rpm,
        viewMode,
        gearboxType: p.gearbox_type,
        gearboxSpeeds: p.gearbox_speeds,
        diffType: p.diff_type,
        finalDrive: p.final_drive,
      });
    }
  }

  function aplicarAlertaRpm(alerta: boolean, motivos: string[]) {
    if (!inputRpm) return;
    if (alerta) {
      inputRpm.classList.add('input-alerta');
      if (rpmAlertaMsg) rpmAlertaMsg.textContent = (motivos || []).join(' | ');
    } else {
      inputRpm.classList.remove('input-alerta');
      if (rpmAlertaMsg) rpmAlertaMsg.textContent = '';
    }
  }

  function atualizarWidget3() {
    const payload = readEnginePayload();
    syncRotorSuggestionUI(payload);
    computeDynoData(payload);
    const { alerta, motivos } = evaluateEvLimits(
      payload,
      engineSim.peakPowerKw,
      EV_I18N[currentLang]
    );
    aplicarAlertaRpm(alerta, motivos);
  }

  function atualizarDados() {
    atualizarMotor3D();
    atualizarWidget3();
    onStateUpdated?.();
  }

  const gearRatioCtrl = createGearRatioControls({
    sectionEl: gearRatiosSection,
    listEl: gearRatiosList,
    isEv: true,
    onChange: (nextRatios) => {
      customGearRatios = nextRatios;
      atualizarDados();
    },
  });

  function syncSubsystemUI() {
    const t = EV_I18N[currentLang];
    const gb = selectGearboxType ? selectGearboxType.value : 'Redutor 1V Direto';
    const isEcvt = gb === 'E-CVT Planetária';
    const isTwoSpd = gb === 'Caixa EV 2V';
    const maxG = getEvMaxGears(gb, isTwoSpd ? '2' : '1');
    if (!isEcvt && maxG !== lastGearCountForRatios) {
      lastGearCountForRatios = maxG;
      customGearRatios = getDefaultGearRatios(maxG, true);
    }
    customGearRatios = gearRatioCtrl.sync(maxG, customGearRatios, isEcvt);
    if (selectGearboxSpeeds) {
      if (isEcvt) {
        selectGearboxSpeeds.value = 'Contínua';
        selectGearboxSpeeds.disabled = true;
        selectGearboxSpeeds.title = t.gbSpeedsEcvtTitle || '';
      } else if (isTwoSpd) {
        selectGearboxSpeeds.value = '2';
        selectGearboxSpeeds.disabled = true;
        selectGearboxSpeeds.title = '';
      } else {
        selectGearboxSpeeds.value = '1';
        selectGearboxSpeeds.disabled = true;
        selectGearboxSpeeds.title = '';
      }
      const grp = selectGearboxSpeeds.closest('.campo-grupo') as HTMLElement | null;
      if (grp) grp.hidden = isEcvt;
    }

    const gbShort = (t.gbTypeShort as Record<string, string>)[gb] || gb;
    const diff = selectDiffType ? selectDiffType.value : 'Diferencial Aberto';
    const diffShort = (t.diffShort as Record<string, string>)[diff] || diff;
    const fdVal = selectFinalDrive
      ? (parseFloat(selectFinalDrive.value) || 9.73).toFixed(2)
      : '9.73';
    const spdShort = isEcvt ? t.gbSteplessShort || 'Cont.' : isTwoSpd ? '2V' : '1V';
    if (gearboxSummaryInfo) {
      gearboxSummaryInfo.textContent = `${gbShort} · ${spdShort} · ${diffShort} · ${fdVal}:1`;
    }

    const chem = selectBatteryChem ? selectBatteryChem.value : 'NMC 811';
    const rawKwh = parseFloat(inputBatteryKwh ? inputBatteryKwh.value : '85');
    const kwhVal =
      Number.isFinite(rawKwh) && rawKwh > 0 ? Math.max(20, Math.min(250, rawKwh)) : 85;
    const cFmt = selectCellFormat ? selectCellFormat.value : 'Prismática';
    const pArch = selectPackArch ? selectPackArch.value : 'Skateboard (Piso)';
    const cFmtShort = (t.cellFormatShort as Record<string, string>)[cFmt] || cFmt;
    const pArchShort = (t.packArchShort as Record<string, string>)[pArch] || pArch;
    if (batterySummaryInfo) {
      batterySummaryInfo.textContent = `${chem} · ${Math.round(kwhVal)} kWh · ${cFmtShort} · ${pArchShort}`;
    }

    if (btnTopEngine) {
      btnTopEngine.style.display = viewMode === 'engine' ? 'none' : 'inline-flex';
    }
    if (btnTopGearbox) {
      btnTopGearbox.textContent = `${t.topGearbox} · ${spdShort}`;
      btnTopGearbox.classList.toggle('ativo', viewMode === 'gearbox' || activeTopPopover === 'gearbox');
      btnTopGearbox.setAttribute('aria-expanded', activeTopPopover === 'gearbox' ? 'true' : 'false');
    }
    if (btnTopBattery) {
      btnTopBattery.textContent = `${t.topBattery} · ${Math.round(kwhVal)} kWh`;
      btnTopBattery.classList.toggle('ativo', viewMode === 'battery' || activeTopPopover === 'battery');
      btnTopBattery.setAttribute('aria-expanded', activeTopPopover === 'battery' ? 'true' : 'false');
    }
    if (btnTopAll) {
      const isAll = viewMode === 'all';
      btnTopAll.classList.toggle('ativo', isAll);
      btnTopAll.setAttribute('aria-pressed', isAll ? 'true' : 'false');
    }
  }

  function setViewAndPopover(
    mode: EvViewMode | null,
    popoverWhich: 'gearbox' | 'battery' | null
  ) {
    if (mode !== null) viewMode = mode;
    activeTopPopover = popoverWhich;
    if (popoverGearbox) popoverGearbox.classList.toggle('aberto', activeTopPopover === 'gearbox');
    if (popoverBattery) popoverBattery.classList.toggle('aberto', activeTopPopover === 'battery');
    syncSubsystemUI();
    atualizarMotor3D();
  }

  function applyLanguage() {
    const t = EV_I18N[currentLang];
    if (appState.activePowertrainMode === 'electric') document.documentElement.lang = currentLang;
    const setTxt = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('ev-btn-3d-autorotate', t.autoRotate);
    setTxt('ev-btn-3d-reset', t.resetView);
    setTxt('ev-lbl-throttle-pos', t.throttleLabel);
    setTxt('ev-lbl-tel-rpm', t.telRpm);
    setTxt('ev-lbl-tel-gear', t.telGear);
    if (telemetryGearPill) telemetryGearPill.title = t.gearTitle;
    if (btnGearDown) {
      btnGearDown.title = t.gearDownTitle;
      btnGearDown.setAttribute('aria-label', t.gearDownTitle);
    }
    if (btnGearUp) {
      btnGearUp.title = t.gearUpTitle;
      btnGearUp.setAttribute('aria-label', t.gearUpTitle);
    }
    setTxt('ev-lbl-tel-units', t.telUnits);
    setTxt('ev-lbl-tel-geo', t.telGeo);
    setTxt('ev-dyno-title', t.dynoTitle);
    setTxt('ev-lbl-est-power', t.estPower);
    setTxt('ev-lbl-est-torque', t.estTorque);
    setTxt('ev-lbl-sum-arch', t.lblSumArch);
    setTxt('ev-lbl-sum-disp', t.lblSumDisp);
    setTxt('ev-lbl-sum-adm', t.lblSumAdm);
    setTxt('ev-lbl-sum-build', t.lblSumBuild);
    if (cfgPageTitle && t.pageTitles[currentPageIdx]) {
      cfgPageTitle.textContent = t.pageTitles[currentPageIdx];
    }
    t.tabLabels?.forEach((lbl, idx) => {
      const dot = byId(`ev-page-dot-${idx}`);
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
    setTxt('ev-lbl-topology', t.lblTopology);
    setTxt('ev-lbl-motor-type', t.lblMotorType);
    setTxt('ev-lbl-stator-diam', t.lblStatorDiam);
    setTxt('ev-lbl-stack-len', t.lblStackLen);
    setTxt('ev-lbl-poles', t.lblPoles);
    setTxt('ev-lbl-winding', t.lblWinding);
    setTxt('ev-lbl-housing-mat', t.lblHousingMat);
    setTxt('ev-lbl-rotor-type', t.lblRotorType);
    setTxt('ev-lbl-cooling', t.lblCooling);
    setTxt('ev-lbl-bearing-type', t.lblBearingType);
    setTxt('ev-lbl-field-weakening', t.lblFieldWeakening);
    setTxt('ev-lbl-regen-mode', t.lblRegenMode);
    setTxt('ev-lbl-rotor-mass', t.lblRotorMass);
    if (inputRotorMass) inputRotorMass.setAttribute('aria-label', t.rotorMassAria);
    setTxt('ev-lbl-voltage', t.lblVoltage);
    setTxt('ev-lbl-inverter', t.lblInverter);
    setTxt('ev-lbl-current-limit', t.lblCurrentLimit);
    setTxt('ev-lbl-battery-chem', t.lblBatteryChem);
    setTxt('ev-lbl-battery-kwh', t.lblBatteryKwh);
    setTxt('ev-lbl-drive-mode', t.lblDriveMode);
    setTxt('ev-lbl-rpm', t.lblRpm);

    engineAudio.syncUI();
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

    const mapOpts = (sel: HTMLSelectElement | null, dict: Record<string, string> | undefined) => {
      if (!sel || !dict) return;
      Array.from(sel.options).forEach((opt) => {
        if (dict[opt.value]) opt.textContent = dict[opt.value];
      });
    };
    mapOpts(selectTopology, t.topologyOpts as Record<string, string>);
    mapOpts(selectMotorType, t.motorTypeOpts as Record<string, string>);
    mapOpts(selectPoles, t.poleOpts as Record<string, string>);
    mapOpts(selectWinding, t.windingOpts as Record<string, string>);
    mapOpts(selectHousingMat, t.housingOpts as Record<string, string>);
    mapOpts(selectRotorType, t.rotorOpts as Record<string, string>);
    mapOpts(selectCooling, t.coolingOpts as Record<string, string>);
    mapOpts(selectBearingType, t.bearingOpts as Record<string, string>);
    mapOpts(selectFieldWeakening, t.fwOpts as Record<string, string>);
    mapOpts(selectRegenMode, t.regenOpts as Record<string, string>);
    mapOpts(selectVoltage, t.voltageOpts as Record<string, string>);
    mapOpts(selectInverter, t.inverterOpts as Record<string, string>);
    mapOpts(selectBatteryChem, t.batteryOpts as Record<string, string>);
    mapOpts(selectDriveMode, t.driveModeOpts as Record<string, string>);
    mapOpts(selectGearboxType, t.gbTypeOpts as Record<string, string>);
    mapOpts(selectGearboxSpeeds, t.gbSpeedOpts as Record<string, string>);
    mapOpts(selectDiffType, t.diffOpts as Record<string, string>);
    mapOpts(selectFinalDrive, t.finalDriveOpts as Record<string, string>);
    mapOpts(selectCellFormat, t.cellFormatOpts as Record<string, string>);
    mapOpts(selectPackArch, t.packArchOpts as Record<string, string>);

    setTxt('ev-gb-panel-title', t.gbPanelTitle);
    setTxt('ev-lbl-gb-type', t.lblGbType);
    setTxt('ev-lbl-gb-speeds', t.lblGbSpeeds);
    setTxt('ev-lbl-diff-type', t.lblDiffType);
    setTxt('ev-lbl-gb-final', t.lblGbFinal);
    setTxt('ev-lbl-gear-ratios', t.lblGearRatios);
    setTxt('ev-btn-gear-ratios-reset', t.btnGearReset);
    setTxt('ev-bat-panel-title', t.batPanelTitle);
    setTxt('ev-lbl-cell-format', t.lblCellFormat);
    setTxt('ev-lbl-pack-arch', t.lblPackArch);
    setTxt('ev-btn-back-launcher', t.backLauncher);
    if (btnBackLauncher) btnBackLauncher.title = t.backLauncherTitle;
    setTxt('ev-btn-top-engine', t.topEngine);
    setTxt('ev-btn-top-all', t.topAll);
    setTxt('ev-btn-gb-back-engine', t.viewEngineBtn);
    setTxt('ev-btn-bat-back-engine', t.viewEngineBtn);
    if (btnTopEngine) btnTopEngine.title = t.topEngineTitle;
    if (btnTopGearbox) btnTopGearbox.title = t.topGearboxTitle;
    if (btnTopBattery) btnTopBattery.title = t.topBatteryTitle;
    if (btnTopAll) btnTopAll.title = t.topAllTitle;

    syncSubsystemUI();
    syncEnginePowerUI();
    atualizarDados();
  }

  // Event listeners
  let explodedHandle: ExplodedInspectHandle | null = null;
  if (motor3D) {
    explodedHandle = bindExplodedAndHoverControls({
      viewer: motor3D,
      btnExploded,
      shellRootId: 'app-ev',
      getLang: () => currentLang,
      getLabels: () => {
        const t = EV_I18N[currentLang];
        return { on: t.explodedOn, off: t.explodedOff, title: t.explodedTitle };
      },
    });
    btnCutaway?.addEventListener('click', () => {
      motor3D.cutaway = !motor3D.cutaway;
      btnCutaway.classList.toggle('ativo', motor3D.cutaway);
      btnCutaway.setAttribute('aria-pressed', motor3D.cutaway ? 'true' : 'false');
      const t = EV_I18N[currentLang];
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

  btnEnginePower?.addEventListener('click', (e) => {
    engineSim.on = !engineSim.on;
    if (engineSim.on) {
      engineAudio.unlock();
      triggerEngineStartPulse(btnEnginePower, throttleControlWrap);
    } else {
      engineAudio.silence();
    }
    if (e.detail > 0) btnEnginePower.blur();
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
    if (appState.activePowertrainMode !== 'electric') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement as HTMLElement | null;
    const isTypingField =
      active &&
      ((active.tagName === 'INPUT' && active !== rangeThrottle) ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT');
    if (isTypingField) return;

    if ((e.code === 'KeyQ' || e.key.toLowerCase() === 'q') && !e.repeat) {
      if (engineSim.maxGears <= 1) return;
      e.preventDefault();
      shiftGear(-1);
      return;
    }
    if ((e.code === 'KeyE' || e.key.toLowerCase() === 'e') && !e.repeat) {
      if (engineSim.maxGears <= 1) return;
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
      active.id !== 'ev-motor-bg-stage'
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
      const t = EV_I18N[currentLang];
      btnSlowMoLabel.textContent = ativo ? `${t.slowMo} ${engineSim.slowMo}x` : t.slowMo;
    }
  });

  btnTopEngine?.addEventListener('click', () => setViewAndPopover('engine', null));
  btnTopAll?.addEventListener('click', () =>
    setViewAndPopover(viewMode === 'all' ? 'engine' : 'all', null)
  );
  btnGbBackEngine?.addEventListener('click', () => setViewAndPopover('engine', null));
  btnBatBackEngine?.addEventListener('click', () => setViewAndPopover('engine', null));
  btnTopGearbox?.addEventListener('click', () => {
    if (viewMode !== 'gearbox') setViewAndPopover('gearbox', 'gearbox');
    else setViewAndPopover('gearbox', activeTopPopover === 'gearbox' ? null : 'gearbox');
  });
  btnTopBattery?.addEventListener('click', () => {
    if (viewMode !== 'battery') setViewAndPopover('battery', 'battery');
    else setViewAndPopover('battery', activeTopPopover === 'battery' ? null : 'battery');
  });
  btnCloseGearbox?.addEventListener('click', () => setViewAndPopover(viewMode, null));
  btnCloseBattery?.addEventListener('click', () => setViewAndPopover(viewMode, null));

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (appState.activePowertrainMode !== 'electric') return;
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

  btnGearRatiosReset?.addEventListener('click', () => {
    const gb = selectGearboxType ? selectGearboxType.value : 'Redutor 1V Direto';
    const spds = selectGearboxSpeeds ? selectGearboxSpeeds.value : '1';
    const maxG = getEvMaxGears(gb, spds);
    lastGearCountForRatios = maxG;
    customGearRatios = getDefaultGearRatios(maxG, true);
    gearRatioCtrl.sync(maxG, customGearRatios, gb === 'E-CVT Planetária');
    atualizarDados();
  });

  [selectGearboxType, selectGearboxSpeeds, selectDiffType, selectFinalDrive].forEach((el) => {
    el?.addEventListener('change', () => {
      syncSubsystemUI();
      atualizarDados();
    });
  });

  [selectBatteryChem, inputBatteryKwh, selectCellFormat, selectPackArch].forEach((el) => {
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

  if (inputRotorMass) {
    inputRotorMass.addEventListener('input', () => {
      const raw = parseFloat(inputRotorMass.value);
      if (Number.isFinite(raw) && raw > 500) inputRotorMass.value = '500';
      atualizarDados();
    });
    inputRotorMass.addEventListener('change', () => {
      const raw = parseFloat(inputRotorMass.value);
      const clamped =
        Number.isFinite(raw) && raw > 0
          ? Math.max(1.0, Math.min(500.0, raw))
          : engineSim.rotorIdealKg || 14.5;
      inputRotorMass.value = String(Math.round(clamped * 10) / 10);
      atualizarDados();
    });
  }

  btnRotorIdeal?.addEventListener('click', () => {
    const ideal = computeIdealRotorKg(readEnginePayload());
    if (inputRotorMass) inputRotorMass.value = ideal.toFixed(1);
    atualizarDados();
  });

  selectMotorType?.addEventListener('change', () => {
    syncMotorAndRotorUI(true);
    atualizarDados();
  });
  selectTopology?.addEventListener('change', atualizarDados);
  selectRotorType?.addEventListener('change', () => {
    syncMotorAndRotorUI(false);
    atualizarDados();
  });

  const bindEvNumericBounds = (
    el: HTMLInputElement | null,
    minVal: number,
    maxVal: number,
    fallbackVal: number
  ) => {
    if (!el) return;
    el.addEventListener('input', () => {
      const raw = parseFloat(el.value);
      if (Number.isFinite(raw) && raw > maxVal) el.value = String(maxVal);
      atualizarDados();
    });
    el.addEventListener('change', () => {
      const raw = parseFloat(el.value);
      const clamped =
        Number.isFinite(raw) && raw > 0
          ? Math.max(minVal, Math.min(maxVal, raw))
          : fallbackVal;
      el.value = String(Math.round(clamped));
      atualizarDados();
    });
  };

  bindEvNumericBounds(inputStatorDiam, 120, 1000, 240);
  bindEvNumericBounds(inputStackLen, 50, 1000, 165);
  bindEvNumericBounds(inputRpm, 3000, 100000, 16000);

  [
    selectPoles,
    selectWinding,
    selectHousingMat,
    selectCooling,
    selectBearingType,
    selectFieldWeakening,
    selectRegenMode,
    selectVoltage,
    selectInverter,
    inputCurrentLimit,
    selectDriveMode,
  ].forEach((el) => {
    el?.addEventListener('input', atualizarDados);
    el?.addEventListener('change', atualizarDados);
  });

  btnPagePrev?.addEventListener('click', () => setActivePage(currentPageIdx - 1));
  btnPageNext?.addEventListener('click', () => setActivePage(currentPageIdx + 1));
  for (let pi = 0; pi < 5; pi++) {
    byId(`ev-page-dot-${pi}`)?.addEventListener('click', () => setActivePage(pi));
  }
  btnBackLauncher?.addEventListener('click', onShowLauncher);
  btnEvGarage?.addEventListener('click', onOpenGarage);
  window.addEventListener('resize', redrawDyno);

  syncMotorAndRotorUI(false);
  syncSubsystemUI();
  syncEnginePowerUI();
  setActivePage(0);
  atualizarDados();

  return {
    activate(lang: AppLang) {
      if (lang !== currentLang) {
        currentLang = lang;
        applyLanguage();
      }
      motor3D?.resumeLoop();
      setActivePage(currentPageIdx);
      redrawDyno();
    },
    deactivate() {
      explodedHandle?.clear();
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
    getSnapshot(): EngineSnapshot {
      const p = readEnginePayload();
      return {
        mode: 'electric',
        config: p,
        peak_power_kw: Math.round(engineSim.peakPowerKw || 0),
        peak_torque_nm: Math.round(engineSim.peakTorqueNm || 0),
        max_rpm: Math.round(p.max_rpm || 16000),
        summary: `${p.topology} · ${p.motor_type} · ${p.voltage}V · ${Math.round(p.battery_kwh)} kWh`,
      };
    },
    loadConfig(cfg: Record<string, unknown>) {
      if (!cfg || typeof cfg !== 'object') return;
      if (selectTopology && cfg.topology) selectTopology.value = String(cfg.topology);
      if (selectMotorType && cfg.motor_type) selectMotorType.value = String(cfg.motor_type);
      if (selectRotorType && cfg.rotor_type) selectRotorType.value = String(cfg.rotor_type);
      syncMotorAndRotorUI(false);
      if (selectRotorType && cfg.rotor_type) selectRotorType.value = String(cfg.rotor_type);
      if (inputStatorDiam && cfg.stator_diam !== undefined) {
        inputStatorDiam.value = String(cfg.stator_diam);
      }
      if (inputStackLen && cfg.stack_len !== undefined) {
        inputStackLen.value = String(cfg.stack_len);
      }
      if (selectPoles && cfg.poles !== undefined) selectPoles.value = String(cfg.poles);
      if (selectWinding && cfg.winding) selectWinding.value = String(cfg.winding);
      if (selectHousingMat && cfg.housing_mat) selectHousingMat.value = String(cfg.housing_mat);
      if (selectCooling && cfg.cooling) selectCooling.value = String(cfg.cooling);
      if (selectBearingType && cfg.bearing_type) {
        selectBearingType.value = String(cfg.bearing_type);
      }
      if (selectFieldWeakening && cfg.field_weakening) {
        selectFieldWeakening.value = String(cfg.field_weakening);
      }
      if (selectRegenMode && cfg.regen_mode) selectRegenMode.value = String(cfg.regen_mode);
      if (inputRotorMass && cfg.rotor_mass !== undefined) {
        inputRotorMass.value = String(cfg.rotor_mass);
      }
      if (selectVoltage && cfg.voltage !== undefined) selectVoltage.value = String(cfg.voltage);
      if (selectInverter && cfg.inverter) selectInverter.value = String(cfg.inverter);
      if (inputCurrentLimit && cfg.current_limit !== undefined) {
        inputCurrentLimit.value = String(cfg.current_limit);
      }
      if (selectBatteryChem && cfg.battery_chem) {
        selectBatteryChem.value = String(cfg.battery_chem);
      }
      if (inputBatteryKwh && cfg.battery_kwh !== undefined) {
        inputBatteryKwh.value = String(cfg.battery_kwh);
      }
      if (selectCellFormat && cfg.cell_format) selectCellFormat.value = String(cfg.cell_format);
      if (selectPackArch && cfg.pack_arch) selectPackArch.value = String(cfg.pack_arch);
      if (selectDriveMode && cfg.drive_mode) selectDriveMode.value = String(cfg.drive_mode);
      if (inputRpm && cfg.max_rpm !== undefined) inputRpm.value = String(cfg.max_rpm);
      if (selectGearboxType && cfg.gearbox_type) {
        selectGearboxType.value = String(cfg.gearbox_type);
      }
      if (selectGearboxSpeeds && cfg.gearbox_speeds !== undefined) {
        selectGearboxSpeeds.value = String(cfg.gearbox_speeds);
      }
      const loadedGb = selectGearboxType ? selectGearboxType.value : 'Redutor 1V Direto';
      const loadedSpds = selectGearboxSpeeds ? selectGearboxSpeeds.value : '1';
      const loadedMaxG = getEvMaxGears(loadedGb, loadedSpds);
      lastGearCountForRatios = loadedMaxG;
      customGearRatios = Array.isArray(cfg.gear_ratios)
        ? resolveGearRatios(loadedMaxG, cfg.gear_ratios.map(Number), true)
        : getDefaultGearRatios(loadedMaxG, true);
      if (selectDiffType && cfg.diff_type) selectDiffType.value = String(cfg.diff_type);
      if (selectFinalDrive && cfg.final_drive !== undefined) {
        const fdStr = Number(cfg.final_drive).toFixed(2);
        const optMatch = Array.from(selectFinalDrive.options).find(
          (o) => o.value === fdStr || parseFloat(o.value) === Number(cfg.final_drive)
        );
        if (optMatch) selectFinalDrive.value = optMatch.value;
      }
      syncSubsystemUI();
      atualizarDados();
      redrawDyno();
    },
    getFineTunerData() {
      const cfg = lastParams || readEnginePayload();
      return {
        peakPowerKw: Math.round(engineSim.peakPowerKw || 0),
        peakTorqueNm: Math.round(engineSim.peakTorqueNm || 0),
        maxRpm: Math.round(cfg.max_rpm || 16000),
        config: cfg,
        effPct: engineSim.effPct || 94,
        hasAlert: Boolean(rpmAlertaMsg && rpmAlertaMsg.classList.contains('ativo')),
        viewer: motor3D,
      };
    },
    applyPartialConfig(patch: Partial<EvConfig>) {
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
