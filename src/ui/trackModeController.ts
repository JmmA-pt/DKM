import { engineAudio } from '../audio/engineAudio';
import { drawTrackChart } from '../charts/trackChart';
import { EvMotor3DViewer } from '../graphics/evViewer';
import { IceMotor3DViewer } from '../graphics/iceViewer';
import {
  ENGINE_EASTER_EGGS,
  getDiscoveredEasterEggIds,
} from '../physics/easterEggs';
import { computeEvDyno } from '../physics/evPhysics';
import { getEvGearboxBehavior, getIceGearboxBehavior, getOutputDriveScale, resolveGearRatios } from '../physics/gearboxSim';
import { computeIceDyno } from '../physics/icePhysics';
import {
  buildTrackGeometry,
  createTrackRunState,
  estimateTrackLap,
  F1_2026_CIRCUITS,
  formatLapTime,
  stepTrackSimulation,
  TRACK_CIRCUIT_LIST,
  TRACK_CIRCUITS,
  type TrackCarSpec,
  type TrackCircuitId,
  type TrackCircuitSpec,
  type TrackGeometry,
  type TrackProfileEstimate,
  type TrackRunState,
  type TrackVehicleInput,
} from '../physics/trackSim';
import {
  DEFAULT_EV_SAMPLE,
  DEFAULT_ICE_SAMPLE,
  getTrackPresetByKey,
  getTrackPresetDynoSummary,
  TRACK_PRESET_ENGINES,
} from '../physics/trackPresets';
import { CHASSIS_BODY_TYPE_SPECS } from '../physics/chassisPhysics';
import { appState } from '../state/appState';
import { garageRepository } from '../storage/garageStorage';
import type {
  AppLang,
  ChassisConfig,
  DynoPoint,
  EngineMode,
  EvConfig,
  EvEngineSim,
  IceConfig,
  IceEngineSim,
  SavedEngine,
  VehicleArchetypeId,
} from '../types/powertrain';
import { TRACK_MENU } from './menus/trackMenu';
import { mountSideMenu } from './sideMenu';
import { createTachometerGauge } from './tachometerGauge';

export interface TrackModeController {
  activate(lang: AppLang): void;
  deactivate(): void;
  setLang(lang: AppLang): void;
  refreshStudioBg(): void;
  refreshPerfMode(): void;
  refreshSavedEngines(): Promise<void>;
  selectSecretEngine(eggId: string): Promise<void>;
  getActiveEngineMode(): EngineMode;
}

const TRK_I18N = {
  pt: {
    backLauncher: '← Início',
    garageBtn: 'Motores Guardados',
    cutawayOn: 'Vista Corte',
    cutawayOff: 'Bloco Fechado',
    autoRotate: 'Auto-Rodar',
    resetView: 'Repor Vista',
    screenTitle: 'TELEMETRIA DE PISTA',
    legAccel: 'Aceleração',
    legCoast: 'Curva / Parcial',
    legBrake: 'Travagem',
    lblSavedEngine: 'MOTOR (PREDEF. / GUARDADO)',
    presetGroupLabel: 'Motores Predefinidos',
    savedGroupLabel: 'Motores Guardados',
    lblCircuit: 'CIRCUITO',
    lblControls: 'SIMULAÇÃO DE VOLTA',
    runStart: '▶ Simular Volta',
    runPause: '⏸ Pausar',
    runResume: '▶ Retomar',
    runDone: '↻ Nova Volta',
    resetBtn: '↺ Reiniciar',
    finishBtn: '⏭ Fim',
    soundOn: '🔊 Som',
    soundOff: '🔇 Mudo',
    cylTitle: 'CICLO DOS CILINDROS (AO VIVO)',
    phaseInt: 'Admissão',
    phaseComp: 'Compressão',
    phaseExp: 'Expansão',
    phaseExh: 'Exaustão',
    telRpm: 'ROTAÇÃO',
    telGear: 'MUDANÇA',
    telPedals: 'ACELERADOR',
    telSpeed: 'VELOCIDADE',
    cardLapTitle: 'TEMPO DE VOLTA (SIM vs EST)',
    cardSpeedTitle: 'VELOCIDADE & SETORES',
    cardDynamicsTitle: 'MOTOR & FORÇAS G',
    cardEnergyTitle: 'CONSUMO & STINT',
    statusIdle: 'Pronto na grelha',
    circuitsF1: 'Fórmula 1 · 2026',
    circuitsOther: 'Outras pistas',
    statusRunning: 'Em pista',
    statusPaused: 'Pausado',
    statusFinished: '🏁 Volta concluída!',
    statusFinishedMulti: (n: number) => `🏁 ${n} voltas concluídas!`,
    estPrefix: 'Est.',
    simPrefix: 'Sim.',
    bestLapPrefix: 'Melhor',
    lapShortPrefix: (cur: number, tot: number) => `V${cur}/${tot}`,
    lapsBtnLabel: (n: number) => (n === 1 ? '1 Volta' : `${n} Voltas`),
    lapsBtnTitle: 'Alterar número de voltas a simular (1, 2 ou 5)',
    lapsBtnDragLabel: '1 Arrancada',
    lapsBtnDragTitle: 'Na Drag Strip a simulação é sempre de 1 arrancada',
    finishBtnTitle: 'Avançar até ao final da simulação',
    deltaFast: 'mais rápido',
    deltaSlow: 'mais lento',
    peakLbl: 'Máx',
    avgLbl: 'Méd',
    shiftsLbl: 'Trocas',
    lapsUnit: 'voltas/depósito',
    lapsUnitEv: 'voltas/carga',
    noSavedOption: '— Sem motores guardados —',
    noSavedPill: 'Sem motor guardado',
    noSavedNotice: 'Sem motores guardados na Garagem — guarda um motor em ICE, Híbrido ou Elétrico para simular em pista.',
    brakeWord: 'Travagem',
    modeLabels: { ice: 'ICE', hybrid: 'HÍBRIDO', electric: 'ELÉTRICO' },
    gearLabel: (g: number, maxG: number, isCvt: boolean) =>
      isCvt && maxG <= 1 ? 'D' : `${g}ª / ${maxG}`,
  },
  en: {
    backLauncher: '← Home',
    garageBtn: 'Saved Engines',
    cutawayOn: 'Cutaway View',
    cutawayOff: 'Solid Block',
    autoRotate: 'Auto-Rotate',
    resetView: 'Reset View',
    screenTitle: 'TRACK TELEMETRY',
    legAccel: 'Throttle',
    legCoast: 'Corner / Coast',
    legBrake: 'Braking',
    lblSavedEngine: 'ENGINE (PRESET / SAVED)',
    presetGroupLabel: 'Predefined Engines',
    savedGroupLabel: 'Saved Engines',
    lblCircuit: 'CIRCUIT',
    lblControls: 'LAP SIMULATION',
    runStart: '▶ Run Lap',
    runPause: '⏸ Pause',
    runResume: '▶ Resume',
    runDone: '↻ Run Again',
    resetBtn: '↺ Reset',
    finishBtn: '⏭ Finish',
    soundOn: '🔊 Sound',
    soundOff: '🔇 Muted',
    cylTitle: 'CYLINDER CYCLE (LIVE)',
    phaseInt: 'Intake',
    phaseComp: 'Compression',
    phaseExp: 'Power',
    phaseExh: 'Exhaust',
    telRpm: 'ENGINE RPM',
    telGear: 'GEAR',
    telPedals: 'THROTTLE',
    telSpeed: 'SPEED',
    cardLapTitle: 'LAP TIME (SIM vs EST)',
    cardSpeedTitle: 'SPEED & SECTORS',
    cardDynamicsTitle: 'POWERTRAIN & G-FORCE',
    cardEnergyTitle: 'ENERGY & STINT',
    statusIdle: 'Ready on grid',
    circuitsF1: 'Formula 1 · 2026',
    circuitsOther: 'Other tracks',
    statusRunning: 'On track',
    statusPaused: 'Paused',
    statusFinished: '🏁 Lap finished!',
    statusFinishedMulti: (n: number) => `🏁 ${n} laps finished!`,
    estPrefix: 'Est.',
    simPrefix: 'Sim.',
    bestLapPrefix: 'Best',
    lapShortPrefix: (cur: number, tot: number) => `L${cur}/${tot}`,
    lapsBtnLabel: (n: number) => (n === 1 ? '1 Lap' : `${n} Laps`),
    lapsBtnTitle: 'Switch number of laps to simulate (1, 2, or 5)',
    lapsBtnDragLabel: '1 Run',
    lapsBtnDragTitle: 'Drag Strip always runs a single standing-start pass',
    finishBtnTitle: 'Fast-forward to end of simulation',
    deltaFast: 'faster',
    deltaSlow: 'slower',
    peakLbl: 'Top',
    avgLbl: 'Avg',
    shiftsLbl: 'Shifts',
    lapsUnit: 'laps/tank',
    lapsUnitEv: 'laps/charge',
    noSavedOption: '— No saved engines —',
    noSavedPill: 'No saved engine',
    noSavedNotice: 'No saved engines in Garage — save an engine in ICE, Hybrid, or Electric to simulate on track.',
    brakeWord: 'Braking',
    modeLabels: { ice: 'ICE', hybrid: 'HYBRID', electric: 'ELECTRIC' },
    gearLabel: (g: number, maxG: number, isCvt: boolean) =>
      isCvt && maxG <= 1 ? 'D' : `G${g} / ${maxG}`,
  },
} as const;

export function createTrackModeController(hooks: {
  onShowLauncher: () => void;
}): TrackModeController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const dashboardMain = byId<HTMLElement>('track-dashboard-main');
  const iceCanvas = byId<HTMLCanvasElement>('track-ice-3d-canvas');
  const evCanvas = byId<HTMLCanvasElement>('track-ev-3d-canvas');
  const btnBackLauncher = byId<HTMLButtonElement>('track-btn-back-launcher');
  const btnCutaway = byId<HTMLButtonElement>('track-btn-3d-cutaway');
  const btnAutoRotate = byId<HTMLButtonElement>('track-btn-3d-autorotate');
  const btnResetView = byId<HTMLButtonElement>('track-btn-3d-reset');

  const engineModeBadge = byId<HTMLElement>('track-engine-mode-pill');
  const cylPhaseHud = byId<HTMLElement>('track-cyl-phase-hud');
  const cylPhasePills = byId<HTMLElement>('track-cyl-phase-pills');
  const telRpmPill = byId<HTMLElement>('track-telemetry-rpm-pill');
  const telRpmVal = byId<HTMLElement>('track-live-rpm-value');
  const shell = byId<HTMLElement>('app-track')!;
  const tachGauge = createTachometerGauge(telRpmPill);
  const telGearVal = byId<HTMLElement>('track-live-gear-value');
  const telPedalVal = byId<HTMLElement>('track-live-throttle-value');
  const brakeLight = byId<HTMLElement>('track-brake-light');
  const telSpeedVal = byId<HTMLElement>('track-live-speed-value');

  const trackCanvas = byId<HTMLCanvasElement>('track-sim-canvas');
  const badgeCircuit = byId<HTMLElement>('track-screen-badge');
  const badgeTimer = byId<HTMLElement>('track-screen-timer');
  const liveReadout = byId<HTMLElement>('track-live-readout');

  const selectEngine = byId<HTMLSelectElement>('trk-select-engine');
  const selectCircuit = byId<HTMLSelectElement>('trk-select-circuit');
  const engineNotice = byId<HTMLElement>('trk-engine-notice');
  const btnRun = byId<HTMLButtonElement>('trk-btn-run');
  const btnSpeed = byId<HTMLButtonElement>('trk-btn-speed');
  const btnReset = byId<HTMLButtonElement>('trk-btn-reset');
  const btnFinish = byId<HTMLButtonElement>('trk-btn-finish');
  const btnSound = byId<HTMLButtonElement>('trk-btn-sound');

  const cardLap = byId<HTMLElement>('trk-card-lap');
  const valLap = byId<HTMLElement>('trk-val-lap');
  const subLap = byId<HTMLElement>('trk-sub-lap');
  const valSpeed = byId<HTMLElement>('trk-val-speed');
  const subSpeed = byId<HTMLElement>('trk-sub-speed');
  const valDyn = byId<HTMLElement>('trk-val-dyn');
  const subDyn = byId<HTMLElement>('trk-sub-dyn');
  const valEnergy = byId<HTMLElement>('trk-val-energy');
  const subEnergy = byId<HTMLElement>('trk-sub-energy');

  let currentLang: AppLang = 'pt';
  let circuitId: TrackCircuitId = 'monza';
  let targetLaps: 1 | 2 | 5 = 1;
  const SIM_PLAYBACK_SPEED = 1;
  let trackSoundOn = true;
  let savedList: SavedEngine[] = [];
  let selectedEngineKey = '';
  let hasSavedEngine = false;
  let activeMode: EngineMode = 'ice';
  let activeIceConfig: IceConfig = { ...DEFAULT_ICE_SAMPLE };
  let activeEvConfig: EvConfig = { ...DEFAULT_EV_SAMPLE };
  let activeVehicleInput: TrackVehicleInput | null = null;
  let geom: TrackGeometry = buildTrackGeometry(circuitId);
  let profile: TrackProfileEstimate | null = null;
  let runState: TrackRunState | null = null;
  let prevShiftCount = 0;
  let prevGearForAudio = 1;
  let lastCylSignature = '';
  let cylPillNodes: HTMLElement[] = [];

  function getActiveViewer(): IceMotor3DViewer | EvMotor3DViewer | null {
    if (!hasSavedEngine) return null;
    return activeMode === 'electric' ? evViewer : iceViewer;
  }

  function isTrackActive(): boolean {
    return appState.activePowertrainMode === 'track';
  }

  function buildTrackIceSimSnapshot(): IceEngineSim {
    const idleRpm = activeIceConfig.combustivel?.includes('Diesel') ? 700 : 880;
    return {
      on: Boolean(runState?.running),
      throttlePct: Math.round((runState?.throttle || 0) * 100),
      spaceHeld: false,
      preSpaceThrottlePct: 0,
      currentRpm: runState ? runState.rpm : idleRpm,
      idleRpm,
      maxRpm: activeIceConfig.max_rpm || 6500,
      inertiaFactor: 1,
      rotInertia: 1,
      slowMo: 1,
      currentGear: runState?.gear || 1,
      maxGears: runState?.maxGears || 6,
      shiftFlashUntil: 0,
      unitMode: 'metric',
      dynoPoints: activeVehicleInput?.dynoPoints || [],
      peakPowerKw: activeVehicleInput?.peakPowerKw || 0,
      peakPowerRpm: activeIceConfig.max_rpm || 6500,
      peakTorqueNm: activeVehicleInput?.peakTorqueNm || 0,
      peakTorqueRpm: Math.round((activeIceConfig.max_rpm || 6500) * 0.65),
      icePeakPowerKw: activeVehicleInput?.peakPowerKw || 0,
      icePeakTorqueNm: activeVehicleInput?.peakTorqueNm || 0,
      evPeakPowerKw: activeMode === 'hybrid' ? activeIceConfig.emotor_kw || 0 : 0,
      hoverRpm: null,
    };
  }

  function buildTrackEvSimSnapshot(): EvEngineSim {
    return {
      on: Boolean(runState?.running),
      throttlePct: Math.round((runState?.throttle || 0) * 100),
      spaceHeld: false,
      preSpaceThrottlePct: 0,
      currentRpm: runState ? runState.rpm : 0,
      idleRpm: 0,
      maxRpm: activeEvConfig.max_rpm || 16000,
      inertiaFactor: 1,
      rotInertia: 1,
      slowMo: 1,
      currentGear: runState?.gear || 1,
      maxGears: runState?.maxGears || 1,
      shiftFlashUntil: 0,
      unitMode: 'metric',
      dynoPoints: activeVehicleInput?.dynoPoints || [],
      peakPowerKw: activeVehicleInput?.peakPowerKw || 0,
      peakPowerRpm: Math.round((activeEvConfig.max_rpm || 16000) * 0.65),
      peakTorqueNm: activeVehicleInput?.peakTorqueNm || 0,
      peakTorqueRpm: 0,
      baseRpm: Math.round((activeEvConfig.max_rpm || 16000) * 0.4),
      effPct: activeVehicleInput?.evEffPct || 94,
      regenKw: 180,
      rotorIdealKg: 14.5,
      isRegening: Boolean(runState && runState.brake > 0.15),
      hoverRpm: null,
    };
  }

  function tickTrackFromViewer(dt: number) {
    if (!isTrackActive() || !runState || !profile || !activeVehicleInput) return;

    if (runState.running && !runState.lapFinished) {
      stepTrackSimulation(runState, geom, profile, activeVehicleInput, dt);

      if (runState.shiftCount > prevShiftCount) {
        const isUp = runState.gear > prevGearForAudio;
        const isDown = runState.gear < prevGearForAudio && runState.gear >= 1;
        prevShiftCount = runState.shiftCount;
        prevGearForAudio = runState.gear;
        if (trackSoundOn) {
          const style =
            activeMode === 'electric'
              ? getEvGearboxBehavior(
                  activeEvConfig.gearbox_type,
                  activeEvConfig.diff_type,
                  activeEvConfig.final_drive
                ).shiftStyle
              : getIceGearboxBehavior(
                  activeIceConfig.gearbox_type,
                  activeIceConfig.clutch_type,
                  activeIceConfig.final_drive,
                  activeIceConfig.clutch_count
                ).shiftStyle;
          engineAudio.playGearShift(isUp, style);
          if ((isUp || isDown) && activeMode !== 'electric') {
            engineAudio.triggerBoostShiftRelease(activeIceConfig, buildTrackIceSimSnapshot());
          }
        }
      }

      if (trackSoundOn) {
        if (activeMode === 'electric') {
          engineAudio.updateEv(activeEvConfig, buildTrackEvSimSnapshot());
        } else {
          engineAudio.updateIce(activeIceConfig, buildTrackIceSimSnapshot(), activeMode === 'hybrid');
        }
      } else {
        engineAudio.silence();
      }

      if (runState.lapFinished) {
        engineAudio.silence();
      }

      updateTelemetryAndCards();
      redrawTrack();
    }

    syncCylinderPhaseHud();
  }

  const iceViewer = iceCanvas
    ? new IceMotor3DViewer(iceCanvas, {
        stageId: 'track-motor-bg-stage',
        dashboardMainId: 'track-dashboard-main',
        isActiveMode: () => isTrackActive() && hasSavedEngine && activeMode !== 'electric',
        isOn: () => Boolean(runState && (runState.running || runState.elapsedSec > 0)),
        getCurrentRpm: () => {
          if (!runState) return 880;
          return runState.running || runState.elapsedSec > 0 ? runState.rpm : 880;
        },
        getMaxRpm: () => activeIceConfig.max_rpm || 6500,
        getIdleRpm: () => (activeIceConfig.combustivel?.includes('Diesel') ? 700 : 880),
        getThrottlePct: () => Math.round((runState?.throttle || 0) * 100),
        getSlowMo: () => 1,
        getCurrentGear: () => runState?.gear ?? 1,
        getOutputDriveScale: () => {
          const b = getIceGearboxBehavior(
            activeIceConfig.gearbox_type,
            activeIceConfig.clutch_type,
            activeIceConfig.final_drive,
            activeIceConfig.clutch_count
          );
          const ratios = resolveGearRatios(
            runState?.maxGears || 6,
            activeIceConfig.gear_ratios,
            false
          );
          const cvtFrac = b.isContinuous
            ? Math.max(0, (runState?.rpm || 0) / Math.max(1, activeIceConfig.max_rpm || 6500))
            : 0;
          return getOutputDriveScale(
            runState?.gear || 1,
            runState?.maxGears || 6,
            false,
            b.finalDriveLoadFactor,
            cvtFrac,
            ratios
          );
        },
        onTick: (dt) => tickTrackFromViewer(dt),
      })
    : null;

  const evViewer = evCanvas
    ? new EvMotor3DViewer(evCanvas, {
        stageId: 'track-motor-bg-stage',
        dashboardMainId: 'track-dashboard-main',
        isActiveMode: () => isTrackActive() && hasSavedEngine && activeMode === 'electric',
        isOn: () => Boolean(runState && runState.running),
        isRegening: () => Boolean(runState && runState.brake > 0.15),
        getCurrentRpm: () => runState?.rpm || 0,
        getMaxRpm: () => activeEvConfig.max_rpm || 16000,
        getThrottlePct: () => Math.round((runState?.throttle || 0) * 100),
        getSlowMo: () => 1,
        getCurrentGear: () => runState?.gear ?? 1,
        getOutputDriveScale: () => {
          const b = getEvGearboxBehavior(
            activeEvConfig.gearbox_type,
            activeEvConfig.diff_type,
            activeEvConfig.final_drive
          );
          const ratios = resolveGearRatios(
            runState?.maxGears || 1,
            activeEvConfig.gear_ratios,
            true
          );
          const cvtFrac = b.isContinuous
            ? Math.max(0, (runState?.rpm || 0) / Math.max(1, activeEvConfig.max_rpm || 16000))
            : 0;
          return getOutputDriveScale(
            runState?.gear || 1,
            runState?.maxGears || 1,
            true,
            b.finalDriveLoadFactor,
            cvtFrac,
            ratios
          );
        },
        onTick: (dt) => tickTrackFromViewer(dt),
      })
    : null;

  // The right-hand column is gone: keeps resetView from panning the camera around it.
  dashboardMain?.classList.add('dyno-hidden');
  // Full width in the bar.
  for (const id of ['trk-select-engine', 'trk-select-circuit', 'trk-lap-controls']) {
    const node = byId<HTMLElement>(id);
    (node?.closest('.campo-grupo') ?? node)?.classList.add('campo-span-2');
  }
  const menu = mountSideMenu(shell, TRACK_MENU, {
    onSelect: (category) => {
      if (category === 'lap') requestAnimationFrame(() => redrawTrack());
    },
    onInset: (inset) => {
      iceViewer?.setViewInset(inset);
      evViewer?.setViewInset(inset);
    },
  });

  function syncCylinderPhaseHud() {
    if (!cylPhaseHud || !cylPhasePills) return;
    const show = hasSavedEngine && activeMode !== 'electric' && Boolean(iceViewer);
    cylPhaseHud.style.display = show ? 'flex' : 'none';
    if (!show || !iceViewer) return;

    const states = iceViewer.getUnitPhaseStates();
    const sig = states.map((s) => s.label).join(',');
    if (sig !== lastCylSignature) {
      lastCylSignature = sig;
      cylPhasePills.innerHTML = states
        .map((s) => `<span class="cyl-pill phase-${s.phase}">${s.label}</span>`)
        .join('');
      cylPillNodes = Array.from(cylPhasePills.children) as HTMLElement[];
    }
    for (let i = 0; i < states.length; i++) {
      const node = cylPillNodes[i];
      if (!node) continue;
      const cls = `cyl-pill phase-${states[i].phase}`;
      if (node.className !== cls) node.className = cls;
    }
  }

  function clearNoEngineState() {
    hasSavedEngine = false;
    activeVehicleInput = null;
    profile = null;
    runState = null;
    engineAudio.silence();
    if (iceCanvas) {
      iceCanvas.hidden = true;
      iceCanvas.style.display = 'none';
    }
    if (evCanvas) {
      evCanvas.hidden = true;
      evCanvas.style.display = 'none';
    }
    if (btnRun) btnRun.disabled = true;
    if (btnReset) btnReset.disabled = true;
    if (btnFinish) btnFinish.disabled = true;
    if (btnCutaway) btnCutaway.disabled = true;
    if (btnAutoRotate) btnAutoRotate.disabled = true;
    if (btnResetView) btnResetView.disabled = true;

    const t = TRK_I18N[currentLang];
    if (engineModeBadge) {
      engineModeBadge.textContent = t.noSavedPill;
      engineModeBadge.className = 'widget-badge';
    }
    syncCylinderPhaseHud();
    updateTelemetryAndCards();
    redrawTrack();
  }

  function applySelectedEngine(entry: {
    mode: EngineMode;
    name: string;
    config: Record<string, unknown>;
    chassis_config?: ChassisConfig;
    archetypeId?: VehicleArchetypeId;
    vehicleWeightTonnes?: number;
    carSpec?: TrackCarSpec;
  }) {
    hasSavedEngine = true;
    activeMode = entry.mode;
    const isEv = entry.mode === 'electric';

    if (iceCanvas) {
      iceCanvas.hidden = isEv;
      iceCanvas.style.display = isEv ? 'none' : 'block';
    }
    if (evCanvas) {
      evCanvas.hidden = !isEv;
      evCanvas.style.display = isEv ? 'block' : 'none';
    }
    if (btnRun) btnRun.disabled = false;
    if (btnReset) btnReset.disabled = false;
    if (btnFinish) btnFinish.disabled = false;
    if (btnCutaway) btnCutaway.disabled = false;
    if (btnAutoRotate) btnAutoRotate.disabled = false;
    if (btnResetView) btnResetView.disabled = false;

    const chassisForEntry = entry.chassis_config
      ? entry.chassis_config
      : entry.archetypeId
        ? undefined
        : appState.getChassisConfig();

    if (isEv) {
      activeEvConfig = {
        ...DEFAULT_EV_SAMPLE,
        ...(entry.config as Partial<EvConfig>),
      };
      const evDyno = computeEvDyno(activeEvConfig);
      activeVehicleInput = {
        mode: 'electric',
        peakPowerKw: evDyno.peakPowerKw,
        peakTorqueNm: evDyno.peakTorqueNm,
        idleRpm: 0,
        maxRpm: activeEvConfig.max_rpm || 16000,
        dynoPoints: evDyno.points as DynoPoint[],
        evConfig: activeEvConfig,
        evEffPct: evDyno.effPct,
        customGearRatios: activeEvConfig.gear_ratios,
        rotInertia: evDyno.rotInertia,
        ...(entry.archetypeId ? { archetypeId: entry.archetypeId } : {}),
        ...(entry.vehicleWeightTonnes ? { vehicleWeightTonnes: entry.vehicleWeightTonnes } : {}),
        ...(chassisForEntry ? { chassisConfig: chassisForEntry } : {}),
      };
      evViewer?.setConfig({
        topology: activeEvConfig.topology,
        motorType: activeEvConfig.motor_type,
        statorDiam: activeEvConfig.stator_diam,
        stackLen: activeEvConfig.stack_len,
        poles: activeEvConfig.poles,
        winding: activeEvConfig.winding,
        housingMat: activeEvConfig.housing_mat,
        rotorType: activeEvConfig.rotor_type,
        cooling: activeEvConfig.cooling,
        bearingType: activeEvConfig.bearing_type,
        fieldWeakening: activeEvConfig.field_weakening,
        regenMode: activeEvConfig.regen_mode,
        rotorMass: activeEvConfig.rotor_mass,
        voltage: activeEvConfig.voltage,
        inverter: activeEvConfig.inverter,
        currentLimit: activeEvConfig.current_limit,
        batteryChem: activeEvConfig.battery_chem,
        batteryKwh: activeEvConfig.battery_kwh,
        cellFormat: activeEvConfig.cell_format,
        packArch: activeEvConfig.pack_arch,
        driveMode: activeEvConfig.drive_mode,
        maxRpm: activeEvConfig.max_rpm,
        gearboxType: activeEvConfig.gearbox_type,
        gearboxSpeeds: activeEvConfig.gearbox_speeds,
        diffType: activeEvConfig.diff_type,
        finalDrive: activeEvConfig.final_drive,
        viewMode: 'all',
      });
      evViewer?.setRightPanelVisible(false);
      if (isTrackActive()) evViewer?.resumeLoop();
    } else {
      const hybridEnabled = entry.mode === 'hybrid';
      activeIceConfig = {
        ...DEFAULT_ICE_SAMPLE,
        ...(entry.config as Partial<IceConfig>),
        ciclo: '4T',
        hybrid_enabled: hybridEnabled,
      };
      const iceDyno = computeIceDyno(activeIceConfig, hybridEnabled);
      const idleRpm = activeIceConfig.combustivel?.includes('Diesel') ? 700 : 880;
      activeVehicleInput = {
        mode: entry.mode,
        peakPowerKw: iceDyno.peakPowerKw,
        peakTorqueNm: iceDyno.peakTorqueNm,
        idleRpm,
        maxRpm: activeIceConfig.max_rpm || 6500,
        dynoPoints: iceDyno.points,
        iceConfig: activeIceConfig,
        customGearRatios: activeIceConfig.gear_ratios,
        rotInertia: iceDyno.rotInertia,
        ...(entry.carSpec ? { carSpec: entry.carSpec } : {}),
        ...(entry.archetypeId ? { archetypeId: entry.archetypeId } : {}),
        ...(entry.vehicleWeightTonnes ? { vehicleWeightTonnes: entry.vehicleWeightTonnes } : {}),
        ...(chassisForEntry ? { chassisConfig: chassisForEntry } : {}),
      };
      iceViewer?.setConfig({
        cilindros: activeIceConfig.cilindros,
        formato: activeIceConfig.formato,
        admissao: activeIceConfig.admissao,
        bore: activeIceConfig.bore,
        stroke: activeIceConfig.stroke,
        maxRpm: activeIceConfig.max_rpm,
        ciclo: '4T',
        combustivel: activeIceConfig.combustivel,
        vAngle: activeIceConfig.v_angle,
        material: activeIceConfig.material,
        pistonMaterial: activeIceConfig.piston_material,
        camshaft: activeIceConfig.camshaft,
        valveType: activeIceConfig.valve_type,
        numValvulas: activeIceConfig.num_valvulas,
        turboConfig: activeIceConfig.turbo_config,
        boostControl: activeIceConfig.boost_control,
        fuelSystem: activeIceConfig.fuel_system,
        intakeType: activeIceConfig.intake_type,
        intakeMaterial: activeIceConfig.intake_material,
        flywheel: activeIceConfig.flywheel,
        damper: activeIceConfig.damper,
        damperWeight: activeIceConfig.damper_weight,
        viewMode: 'all',
        gearboxType: activeIceConfig.gearbox_type,
        gearboxSpeeds: activeIceConfig.gearbox_speeds,
        gearRatios: activeIceConfig.gear_ratios,
        clutchType: activeIceConfig.clutch_type,
        finalDrive: activeIceConfig.final_drive,
        exhaustType: activeIceConfig.exhaust_type,
        exhaustMuffler: activeIceConfig.exhaust_muffler,
        exhaustTips: activeIceConfig.exhaust_tips,
        exhaustJunction: activeIceConfig.exhaust_junction,
        exhaustDiameter: activeIceConfig.exhaust_diameter,
        radiatorType: activeIceConfig.radiator_type,
        hybridEnabled,
        hybridType: activeIceConfig.hybrid_type,
        emotorArch: activeIceConfig.emotor_arch,
        emotorKw: activeIceConfig.emotor_kw,
        emotorWinding: activeIceConfig.emotor_winding,
        emotorCooling: activeIceConfig.emotor_cooling,
        inverterType: activeIceConfig.inverter_type,
        hvVoltage: activeIceConfig.hv_voltage,
        batteryArch: activeIceConfig.battery_arch,
        batteryChem: activeIceConfig.battery_chem,
        cellFormat: activeIceConfig.cell_format,
        batteryKwh: activeIceConfig.battery_kwh,
        hybridMode: activeIceConfig.hybrid_mode,
        turboBar: activeIceConfig.turbo_bar,
        scBar: activeIceConfig.sc_bar,
      });
      iceViewer?.setRightPanelVisible(false);
      if (isTrackActive()) iceViewer?.resumeLoop();
    }

    const t = TRK_I18N[currentLang];
    if (engineModeBadge) {
      engineModeBadge.textContent = `${t.modeLabels[activeMode]} · ${entry.name}`;
      engineModeBadge.className = `widget-badge db-mode-${activeMode}`;
    }

    recomputeProfileAndReset();
    syncCylinderPhaseHud();
  }

  function getSelectedEngineEntry(key: string): {
    mode: EngineMode;
    name: string;
    config: Record<string, unknown>;
    chassis_config?: ChassisConfig;
    archetypeId?: VehicleArchetypeId;
    vehicleWeightTonnes?: number;
    carSpec?: TrackCarSpec;
  } | null {
    const preset = getTrackPresetByKey(key);
    if (preset) {
      return {
        mode: preset.mode,
        name: preset.name[currentLang],
        config: preset.config as unknown as Record<string, unknown>,
      };
    }
    if (key.startsWith('secret:')) {
      const eggId = key.slice(7);
      const discovered = getDiscoveredEasterEggIds();
      const egg = discovered.includes(eggId)
        ? ENGINE_EASTER_EGGS.find((e) => e.id === eggId)
        : undefined;
      if (!egg) return null;
      const mode: EngineMode = egg.config.hybrid_enabled ? 'hybrid' : 'ice';
      return {
        mode,
        name: `${egg.triggerLabel} · ${egg.carName}`,
        config: egg.config as unknown as Record<string, unknown>,
        archetypeId: egg.archetypeId,
        vehicleWeightTonnes: egg.weightT,
        ...(egg.carSpec ? { carSpec: egg.carSpec } : {}),
      };
    }
    if (!key.startsWith('saved:')) return null;
    const id = Number(key.slice(6));
    const saved = savedList.find((e) => Number(e.id) === id);
    return saved
      ? {
          mode: saved.mode,
          name: saved.name,
          config: saved.config,
          ...(saved.chassis_config ? { chassis_config: saved.chassis_config } : {}),
        }
      : null;
  }

  function escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/"/g, '&quot;');
  }

  async function refreshSavedEngines() {
    savedList = await garageRepository.list();
    const t = TRK_I18N[currentLang];

    if (engineNotice) {
      engineNotice.hidden = true;
    }

    const savedOpts = savedList.map((e) => ({
      key: `saved:${e.id}`,
      label: `[${t.modeLabels[e.mode]}] ${e.name} (${Math.round(e.peak_power_kw)} kW · ${Math.round(e.peak_torque_nm)} Nm${e.chassis_config ? ` · +Chassis` : ''})`,
    }));

    const presetOpts = TRACK_PRESET_ENGINES.map((p) => {
      const dyno = getTrackPresetDynoSummary(p);
      return {
        key: p.key,
        label: `[${t.modeLabels[p.mode]}] ${p.name[currentLang]} (${Math.round(dyno.peakPowerKw)} kW · ${Math.round(dyno.peakTorqueNm)} Nm)`,
      };
    });

    const allOpts = [...savedOpts, ...presetOpts];
    if (allOpts.length === 0) {
      clearNoEngineState();
      return;
    }

    const activeSecret = selectedEngineKey.startsWith('secret:')
      ? getSelectedEngineEntry(selectedEngineKey)
      : null;
    const hasPrev = allOpts.some((o) => o.key === selectedEngineKey);
    if (!activeSecret) {
      selectedEngineKey = hasPrev ? selectedEngineKey : allOpts[0].key;
    }

    if (selectEngine) {
      selectEngine.disabled = false;
      const renderOpt = (o: { key: string; label: string }) =>
        `<option value="${escapeHtml(o.key)}">${escapeHtml(o.label)}</option>`;
      const groups: string[] = [];
      if (savedOpts.length > 0) {
        groups.push(
          `<optgroup label="${escapeHtml(t.savedGroupLabel)}">${savedOpts.map(renderOpt).join('')}</optgroup>`
        );
      }
      groups.push(
        `<optgroup label="${escapeHtml(t.presetGroupLabel)}">${presetOpts.map(renderOpt).join('')}</optgroup>`
      );
      // A secret engine is in no group: listed on top, so that the menu shows what is on track.
      if (activeSecret) groups.unshift(renderOpt({ key: selectedEngineKey, label: activeSecret.name }));
      selectEngine.innerHTML = groups.join('');
      selectEngine.value = selectedEngineKey;
    }

    const found = activeSecret || getSelectedEngineEntry(selectedEngineKey) || getSelectedEngineEntry(allOpts[0].key);
    if (found) {
      applySelectedEngine(found);
    } else {
      clearNoEngineState();
    }
  }

  function getEffectiveTargetLaps(): 1 | 2 | 5 {
    return geom.spec.isDragStrip ? 1 : targetLaps;
  }

  function recomputeProfileAndReset() {
    geom = buildTrackGeometry(circuitId);
    if (!hasSavedEngine || !activeVehicleInput) {
      profile = null;
      runState = null;
      engineAudio.silence();
      updateTelemetryAndCards();
      redrawTrack();
      return;
    }
    profile = estimateTrackLap(geom, activeVehicleInput);
    runState = createTrackRunState(
      geom,
      profile,
      activeVehicleInput,
      SIM_PLAYBACK_SPEED,
      getEffectiveTargetLaps()
    );
    prevShiftCount = 0;
    prevGearForAudio = runState.gear;
    engineAudio.silence();
    updateTelemetryAndCards();
    redrawTrack();
  }

  function updateTelemetryAndCards() {
    const t = TRK_I18N[currentLang];
    const spec = geom.spec;

    if (badgeCircuit) {
      const km = (spec.lengthMeters / 1000).toFixed(2);
      badgeCircuit.textContent = `${spec.shortName.toUpperCase()} · ${km} KM`;
    }

    if (!profile || !runState) {
      if (badgeTimer) badgeTimer.textContent = '--:--.--';
      if (liveReadout) liveReadout.textContent = t.noSavedPill;
      if (telRpmVal) telRpmVal.textContent = '0 RPM';
      tachGauge.update(0, 8000, false);
      if (telGearVal) telGearVal.textContent = '—';
      if (telPedalVal) telPedalVal.textContent = '0%';
      brakeLight?.classList.remove('ativo');
      if (telSpeedVal) telSpeedVal.textContent = '0 km/h';
      if (btnRun) btnRun.textContent = t.runStart;
      if (btnSpeed) {
        const isDrag = Boolean(spec.isDragStrip);
        btnSpeed.disabled = isDrag;
        btnSpeed.textContent = isDrag ? t.lapsBtnDragLabel : t.lapsBtnLabel(targetLaps);
        btnSpeed.title = isDrag ? t.lapsBtnDragTitle : t.lapsBtnTitle;
        btnSpeed.classList.toggle('ativo', !isDrag && targetLaps > 1);
      }
      if (btnSound) {
        btnSound.classList.toggle('ativo', trackSoundOn);
        btnSound.textContent = trackSoundOn ? t.soundOn : t.soundOff;
      }
      if (cardLap) cardLap.classList.remove('is-lap-done');
      if (valLap) valLap.textContent = '--:--.--';
      if (subLap) subLap.textContent = t.noSavedNotice;
      if (valSpeed) valSpeed.textContent = '—';
      if (subSpeed) subSpeed.textContent = 'S1 — · S2 — · S3 —';
      if (valDyn) valDyn.textContent = '—';
      if (subDyn) subDyn.textContent = '—';
      if (valEnergy) valEnergy.textContent = '—';
      if (subEnergy) subEnergy.textContent = '—';
      return;
    }

    const estTotalSec = profile.estLapTimeSec * runState.totalLaps;

    if (badgeTimer) {
      if (runState.elapsedSec > 0 || runState.lapFinished) {
        const lapTag =
          runState.totalLaps > 1
            ? `${t.lapShortPrefix(runState.currentLap, runState.totalLaps)} · `
            : '';
        badgeTimer.textContent = `${lapTag}${formatLapTime(runState.elapsedSec)}`;
      } else {
        const lapTag = runState.totalLaps > 1 ? `${runState.totalLaps}× · ` : '';
        badgeTimer.textContent = `${lapTag}${t.estPrefix} ${formatLapTime(estTotalSec)}`;
      }
    }

    const gStr = t.gearLabel(runState.gear, runState.maxGears, runState.isContinuousGearbox);
    const pct = Math.round(runState.progress * 100);

    if (liveReadout) {
      const lapTag =
        runState.totalLaps > 1
          ? `${t.lapShortPrefix(runState.currentLap, runState.totalLaps)} · `
          : '';
      liveReadout.textContent = `${lapTag}${runState.speedKmh} km/h · ${Math.round(runState.rpm)} RPM · ${gStr} · ${pct}%`;
    }
    if (telRpmVal) telRpmVal.textContent = `${Math.round(runState.rpm)} RPM`;
    tachGauge.update(runState.rpm, activeVehicleInput?.maxRpm || 6500, runState.running);
    if (telGearVal) telGearVal.textContent = gStr;
    if (telPedalVal) telPedalVal.textContent = `${Math.round(runState.throttle * 100)}%`;
    brakeLight?.classList.toggle('ativo', runState.brake > 0.15);
    if (telSpeedVal) telSpeedVal.textContent = `${runState.speedKmh} km/h`;

    if (btnRun) {
      btnRun.classList.toggle('ativo', runState.running);
      btnRun.textContent = runState.lapFinished
        ? t.runDone
        : runState.running
          ? t.runPause
          : runState.elapsedSec > 0
            ? t.runResume
            : t.runStart;
    }

    if (btnSpeed) {
      const isDrag = Boolean(spec.isDragStrip);
      btnSpeed.disabled = isDrag;
      btnSpeed.textContent = isDrag ? t.lapsBtnDragLabel : t.lapsBtnLabel(targetLaps);
      btnSpeed.title = isDrag ? t.lapsBtnDragTitle : t.lapsBtnTitle;
      btnSpeed.classList.toggle('ativo', !isDrag && targetLaps > 1);
    }
    if (btnSound) {
      btnSound.classList.toggle('ativo', trackSoundOn);
      btnSound.textContent = trackSoundOn ? t.soundOn : t.soundOff;
    }

    if (cardLap) cardLap.classList.toggle('is-lap-done', runState.lapFinished);

    if (valLap) {
      if (runState.lapFinished) {
        if (runState.totalLaps > 1) {
          valLap.textContent = `${t.simPrefix} ${formatLapTime(runState.elapsedSec)} · ${t.bestLapPrefix} ${formatLapTime(runState.bestLapTimeSec ?? runState.elapsedSec)}`;
        } else {
          valLap.textContent = `${t.simPrefix} ${formatLapTime(runState.elapsedSec)} · ${t.estPrefix} ${formatLapTime(estTotalSec)}`;
        }
      } else if (runState.running || runState.elapsedSec > 0) {
        valLap.textContent = `${formatLapTime(runState.elapsedSec)} / ${t.estPrefix} ${formatLapTime(estTotalSec)}`;
      } else {
        valLap.textContent = `${t.estPrefix} ${formatLapTime(estTotalSec)}`;
      }
    }

    if (subLap) {
      if (runState.lapFinished) {
        const diff = runState.elapsedSec - estTotalSec;
        const absDiff = Math.abs(diff).toFixed(2);
        const deltaStr =
          Math.abs(diff) < 0.05
            ? '±0.00s'
            : diff < 0
              ? `-${absDiff}s (${t.deltaFast})`
              : `+${absDiff}s (${t.deltaSlow})`;
        const doneLabel =
          runState.totalLaps > 1 ? t.statusFinishedMulti(runState.totalLaps) : t.statusFinished;
        subLap.textContent = `${doneLabel} · Δ ${deltaStr}`;
      } else {
        const lapStr =
          runState.totalLaps > 1
            ? `${t.lapShortPrefix(runState.currentLap, runState.totalLaps)} · `
            : '';
        const bestStr =
          runState.bestLapTimeSec !== null
            ? ` · ${t.bestLapPrefix} ${formatLapTime(runState.bestLapTimeSec)}`
            : '';
        const st = runState.running
          ? `${t.statusRunning} · ${lapStr}S${runState.currentSector} (${pct}%)${bestStr}`
          : runState.elapsedSec > 0
            ? `${t.statusPaused} · ${lapStr}S${runState.currentSector} (${pct}%)${bestStr}`
            : `${t.statusIdle} · ${currentLang === 'en' ? spec.characteristicEn : spec.characteristicPt}`;
        subLap.textContent = st;
      }
    }

    if (valSpeed) {
      if (runState.lapFinished || runState.elapsedSec > 0) {
        valSpeed.textContent = `${t.peakLbl} ${runState.peakSpeedKmh} km/h · ${t.avgLbl} ${runState.avgSpeedKmh} km/h`;
      } else {
        valSpeed.textContent = `${t.peakLbl} ${profile.estTopSpeedKmh} km/h · ${t.avgLbl} ${profile.estAvgSpeedKmh} km/h`;
      }
    }

    if (subSpeed) {
      const s1 = runState.sectorTimesSec[0] ?? profile.estSectorTimesSec[0];
      const s2 = runState.sectorTimesSec[1] ?? profile.estSectorTimesSec[1];
      const s3 = runState.sectorTimesSec[2] ?? profile.estSectorTimesSec[2];
      const tag = (idx: 0 | 1 | 2, val: number) =>
        runState!.sectorTimesSec[idx] !== null ? `${val.toFixed(1)}s` : `~${val.toFixed(1)}s`;
      subSpeed.textContent = `S1 ${tag(0, s1)} · S2 ${tag(1, s2)} · S3 ${tag(2, s3)}`;
    }

    if (valDyn) {
      if (runState.lapFinished || runState.elapsedSec > 0) {
        valDyn.textContent = `${Math.round(runState.peakPowerKwUsed)} kW ${t.peakLbl} · ${runState.shiftCount} ${t.shiftsLbl}`;
      } else {
        valDyn.textContent = `${profile.powerToWeightKwPerT} kW/T · ${Math.round(activeVehicleInput?.peakPowerKw || 0)} kW`;
      }
    }

    if (subDyn) {
      if (runState.lapFinished || runState.elapsedSec > 0) {
        subDyn.textContent = `Lat ${runState.peakLatG.toFixed(2)}G · Acc ${runState.peakAccelG.toFixed(2)}G · Brk ${runState.peakBrakeG.toFixed(2)}G`;
      } else {
        const chassisSpec = profile.resolvedChassisType
          ? CHASSIS_BODY_TYPE_SPECS[profile.resolvedChassisType]
          : null;
        const chassisTag = chassisSpec
          ? ` · ${currentLang === 'en' ? chassisSpec.labelEn : chassisSpec.labelPt} (${profile.resolvedMassKg} kg · CdA ${profile.resolvedCdA.toFixed(2)})`
          : ` · ${profile.resolvedMassKg} kg · CdA ${profile.resolvedCdA.toFixed(2)}`;
        subDyn.textContent = `${Math.round(activeVehicleInput?.peakTorqueNm || 0)} Nm · ${activeVehicleInput?.maxRpm || 6500} RPM${chassisTag}`;
      }
    }

    if (valEnergy) {
      const unit = profile.isElectric ? 'kWh' : 'L';
      const estEnergyTotal = profile.estFuelOrEnergyLap * runState.totalLaps;
      if (runState.lapFinished) {
        valEnergy.textContent = `${runState.fuelOrEnergyUsed.toFixed(2)} ${unit} (${t.estPrefix} ${estEnergyTotal.toFixed(2)} ${unit})`;
      } else if (runState.elapsedSec > 0) {
        valEnergy.textContent = `${runState.fuelOrEnergyUsed.toFixed(2)} ${unit} / ${t.estPrefix} ${estEnergyTotal.toFixed(2)} ${unit}`;
      } else {
        valEnergy.textContent = `~${profile.estFuelOrEnergyLap.toFixed(2)} ${unit} / ${currentLang === 'en' ? 'lap' : 'volta'}`;
      }
    }

    if (subEnergy) {
      const stintText = profile.isElectric ? t.lapsUnitEv : t.lapsUnit;
      const lapsDone = Math.max(1, runState.lapTimesSec.length);
      const usedPerLap = runState.lapFinished
        ? Math.max(0.05, runState.fuelOrEnergyUsed / lapsDone)
        : Math.max(0.05, profile.estFuelOrEnergyLap);
      const cap = profile.isElectric
        ? Math.max(20, Number(activeEvConfig.battery_kwh) || 85) * 0.92
        : 58;
      const stintLaps = Math.max(1, Math.round((cap / usedPerLap) * 10) / 10);
      const redlineInfo =
        runState.lapFinished && runState.redlineSec > 0.2
          ? ` · Redline ${runState.redlineSec.toFixed(1)}s`
          : '';
      subEnergy.textContent = `Stint ~${stintLaps} ${stintText}${redlineInfo}`;
    }
  }

  function redrawTrack() {
    if (!trackCanvas || !isTrackActive()) return;
    drawTrackChart(trackCanvas, geom, profile, runState, {
      lang: currentLang,
      showCornerNames: true,
    });
  }

  function populateCircuitOptions() {
    if (!selectCircuit) return;
    const prev = selectCircuit.value || circuitId;
    const option = (c: TrackCircuitSpec) => {
      const km = (c.lengthMeters / 1000).toFixed(2);
      return `<option value="${c.id}">${c.shortName} (${c.countryCode} · ${km} km)</option>`;
    };
    const isF1 = (c: TrackCircuitSpec) => (F1_2026_CIRCUITS as readonly string[]).includes(c.id);
    const t = TRK_I18N[currentLang];
    selectCircuit.innerHTML =
      `<optgroup label="${t.circuitsF1}">${TRACK_CIRCUIT_LIST.filter(isF1).map(option).join('')}</optgroup>` +
      `<optgroup label="${t.circuitsOther}">${TRACK_CIRCUIT_LIST.filter((c) => !isF1(c)).map(option).join('')}</optgroup>`;
    selectCircuit.value = TRACK_CIRCUITS[prev as TrackCircuitId] ? prev : circuitId;
  }

  function applyLanguage() {
    const t = TRK_I18N[currentLang];
    const setTxt = (id: string, v: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = v;
    };
    setTxt('track-btn-back-launcher', t.backLauncher);
    setTxt('track-btn-3d-autorotate', t.autoRotate);
    setTxt('track-btn-3d-reset', t.resetView);
    setTxt('track-screen-title', t.screenTitle);
    setTxt('track-leg-accel', t.legAccel);
    setTxt('track-leg-coast', t.legCoast);
    setTxt('track-leg-brake', t.legBrake);
    setTxt('trk-lbl-engine', t.lblSavedEngine);
    setTxt('trk-lbl-circuit', t.lblCircuit);
    setTxt('trk-lbl-controls', t.lblControls);
    setTxt('trk-lbl-card-lap', t.cardLapTitle);
    setTxt('trk-lbl-card-speed', t.cardSpeedTitle);
    setTxt('trk-lbl-card-dyn', t.cardDynamicsTitle);
    setTxt('trk-lbl-card-energy', t.cardEnergyTitle);
    setTxt('track-lbl-cyl-phase-title', t.cylTitle);
    setTxt('track-lbl-phase-int', t.phaseInt);
    setTxt('track-lbl-phase-comp', t.phaseComp);
    setTxt('track-lbl-phase-exp', t.phaseExp);
    setTxt('track-lbl-phase-exh', t.phaseExh);
    setTxt('track-lbl-tel-rpm', t.telRpm);
    setTxt('track-lbl-tel-gear', t.telGear);
    setTxt('track-lbl-tel-throttle', t.telPedals);
    if (brakeLight) {
      brakeLight.title = t.brakeWord;
      brakeLight.ariaLabel = t.brakeWord;
    }
    setTxt('track-lbl-tel-speed', t.telSpeed);

    if (btnCutaway) {
      const v = getActiveViewer();
      const isCut = v ? v.cutaway : true;
      btnCutaway.textContent = isCut ? t.cutawayOn : t.cutawayOff;
    }
    if (btnReset) btnReset.textContent = t.resetBtn;
    if (btnFinish) {
      btnFinish.textContent = t.finishBtn;
      btnFinish.title = t.finishBtnTitle;
    }
    populateCircuitOptions();
    updateTelemetryAndCards();
    menu.setLang(currentLang);
  }

  // Event bindings
  btnBackLauncher?.addEventListener('click', () => hooks.onShowLauncher());

  btnCutaway?.addEventListener('click', () => {
    const v = getActiveViewer();
    const next = !(v ? v.cutaway : true);
    if (iceViewer) {
      iceViewer.cutaway = next;
      iceViewer._needsRender = true;
    }
    if (evViewer) {
      evViewer.cutaway = next;
      evViewer._needsRender = true;
    }
    btnCutaway.classList.toggle('ativo', next);
    btnCutaway.setAttribute('aria-pressed', next ? 'true' : 'false');
    btnCutaway.textContent = TRK_I18N[currentLang][next ? 'cutawayOn' : 'cutawayOff'];
  });

  btnAutoRotate?.addEventListener('click', () => {
    const v = getActiveViewer();
    const next = !(v ? v.autoRotate : false);
    if (iceViewer) iceViewer.autoRotate = next;
    if (evViewer) evViewer.autoRotate = next;
    btnAutoRotate.classList.toggle('ativo', next);
    btnAutoRotate.setAttribute('aria-pressed', next ? 'true' : 'false');
  });

  btnResetView?.addEventListener('click', () => {
    iceViewer?.resetView();
    evViewer?.resetView();
  });

  selectEngine?.addEventListener('change', () => {
    selectedEngineKey = selectEngine.value;
    const found = getSelectedEngineEntry(selectedEngineKey);
    if (found) {
      applySelectedEngine(found);
    }
  });

  selectCircuit?.addEventListener('change', () => {
    const val = selectCircuit.value as TrackCircuitId;
    if (TRACK_CIRCUITS[val]) {
      circuitId = val;
      recomputeProfileAndReset();
    }
  });

  btnRun?.addEventListener('click', () => {
    if (!profile || !activeVehicleInput) recomputeProfileAndReset();
    if (!profile || !activeVehicleInput || !runState) return;
    if (trackSoundOn) engineAudio.unlock();

    if (runState.lapFinished) {
      runState = createTrackRunState(
        geom,
        profile,
        activeVehicleInput,
        SIM_PLAYBACK_SPEED,
        getEffectiveTargetLaps()
      );
      prevShiftCount = 0;
      prevGearForAudio = runState.gear;
      runState.running = true;
    } else {
      runState.running = !runState.running;
      if (runState.running) runState.simSpeed = SIM_PLAYBACK_SPEED;
      else engineAudio.silence();
    }
    updateTelemetryAndCards();
    redrawTrack();
    if (runState.running) {
      menu.open('lap');
      byId<HTMLElement>('widget-track-sim')?.scrollIntoView({ block: 'nearest' });
    }
  });

  btnSpeed?.addEventListener('click', () => {
    if (geom.spec.isDragStrip) return;
    targetLaps = targetLaps === 1 ? 2 : targetLaps === 2 ? 5 : 1;
    if (runState) {
      if (runState.lapFinished) {
        recomputeProfileAndReset();
        return;
      }
      runState.totalLaps = Math.max(runState.currentLap, targetLaps);
    }
    updateTelemetryAndCards();
    redrawTrack();
  });

  btnReset?.addEventListener('click', () => recomputeProfileAndReset());

  btnFinish?.addEventListener('click', () => {
    if (!profile || !activeVehicleInput) recomputeProfileAndReset();
    if (!profile || !activeVehicleInput) return;
    if (!runState || runState.lapFinished) {
      runState = createTrackRunState(
        geom,
        profile,
        activeVehicleInput,
        SIM_PLAYBACK_SPEED,
        getEffectiveTargetLaps()
      );
    }
    runState.running = true;
    runState.simSpeed = 10;
    const maxSteps = Math.max(3000, runState.totalLaps * 4000);
    let guard = 0;
    while (!runState.lapFinished && guard < maxSteps) {
      stepTrackSimulation(runState, geom, profile, activeVehicleInput, 0.08);
      guard++;
    }
    runState.simSpeed = SIM_PLAYBACK_SPEED;
    runState.running = false;
    engineAudio.silence();
    updateTelemetryAndCards();
    redrawTrack();
    if (runState.running) {
      menu.open('lap');
      byId<HTMLElement>('widget-track-sim')?.scrollIntoView({ block: 'nearest' });
    }
  });

  btnSound?.addEventListener('click', () => {
    trackSoundOn = !trackSoundOn;
    if (trackSoundOn) engineAudio.unlock();
    else engineAudio.silence();
    updateTelemetryAndCards();
  });

  if (typeof ResizeObserver !== 'undefined' && trackCanvas?.parentElement) {
    new ResizeObserver(() => redrawTrack()).observe(trackCanvas.parentElement);
  }
  window.addEventListener('resize', () => {
    if (isTrackActive()) {
      iceViewer?.resize();
      evViewer?.resize();
      redrawTrack();
    }
  });

  populateCircuitOptions();
  applyLanguage();

  return {
    activate(lang: AppLang) {
      currentLang = lang === 'en' ? 'en' : 'pt';
      applyLanguage();
      void refreshSavedEngines().then(() => {
        if (hasSavedEngine) {
          if (activeMode === 'electric') {
            evViewer?.resize();
            evViewer?.setRightPanelVisible(false);
            evViewer?.resumeLoop();
          } else {
            iceViewer?.resize();
            iceViewer?.setRightPanelVisible(false);
            iceViewer?.resumeLoop();
          }
        }
        requestAnimationFrame(() => redrawTrack());
      });
    },
    deactivate() {
      if (runState) runState.running = false;
      engineAudio.silence();
      updateTelemetryAndCards();
    },
    setLang(lang: AppLang) {
      if (lang !== currentLang) {
        currentLang = lang;
        applyLanguage();
        void refreshSavedEngines();
      }
    },
    refreshStudioBg() {
      iceViewer?.rebuildEnv();
      evViewer?.rebuildEnv();
    },
    refreshPerfMode() {
      iceViewer?.resize();
      iceViewer?.rebuildScene();
      evViewer?.resize();
      evViewer?.rebuildScene();
      redrawTrack();
    },
    refreshSavedEngines,
    async selectSecretEngine(eggId: string) {
      selectedEngineKey = `secret:${eggId}`;
      await refreshSavedEngines();
    },
    getActiveEngineMode() {
      return activeMode;
    },
  };
}
