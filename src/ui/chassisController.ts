import { Chassis3DViewer } from '../graphics/chassisViewer';
import {
  BRAKE_MATERIAL_SPECS,
  BRAKE_PISTON_OPTIONS,
  BRAKE_TYPE_SPECS,
  computeChassisMetrics,
  DIFF_MATERIAL_SPECS,
  DIFF_TYPE_SPECS,
  DRIVETRAIN_MATERIAL_SPECS,
  DRIVETRAIN_TYPE_SPECS,
  ENGINE_POSITION_SPECS,
  getOptionLabel,
  SUSPENSION_MATERIAL_SPECS,
  SUSPENSION_TYPE_SPECS,
  type ChassisOptionSpec,
} from '../physics/chassisPhysics';
import { appState } from '../state/appState';
import type {
  AppLang,
  BrakeMaterial,
  BrakePistonCount,
  BrakeType,
  ChassisConfig,
  DifferentialMaterial,
  DifferentialType,
  DrivetrainMaterial,
  DrivetrainType,
  EnginePosition,
  EngineSnapshot,
  SuspensionMaterial,
  SuspensionType,
} from '../types/powertrain';
import { bindExplodedAndHoverControls, type ExplodedInspectHandle } from './partInspect';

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
    runOn: '⏸ Pausar Rolos',
    runOff: '▶ Ligar Rolos',
    brakeActive: '🔥 A Travar...',
    brakeIdle: '🛑 Testar Travão',
    telSpeedLbl: 'ROLOS',
    telLaunchLbl: 'TRAÇÃO ARRANQUE',
    telBrakeLbl: '100–0 KM/H',
    telLatLbl: 'CURVA LATERAL',
    panelTitle: 'DINÂMICA DO CHASSIS',
    barLaunch: 'Arranque / Tração',
    barBrake: 'Desaceleração Travagem',
    barCorner: 'Aderência Lateral',
    barFade: 'Resistência Térmica Travões',
    pageTitles: [
      '1 · DIMENSÕES DO CHASSIS & EQUILÍBRIO',
      '2 · TRAÇÃO & VEIOS DE TRANSMISSÃO',
      '3 · DIFERENCIAL & CARRETOS',
      '4 · SISTEMA DE TRAVÕES',
      '5 · SUSPENSÃO & ALTURA AO SOLO',
      '6 · FINE TUNER · IA',
    ],
    liveBadge: 'MODELO 3D ATIVO',
    lblWheelbase: 'DISTÂNCIA ENTRE EIXOS',
    lblTrackWidth: 'LARGURA / BITOLA',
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
    lblSuspType: 'TIPO DE SUSPENSÃO',
    lblSuspMat: 'MATERIAL BRAÇOS & MOLAS',
    lblRideHeight: 'ALTURA AO SOLO',
    mDtLbl: 'TRAÇÃO & MOTOR',
    mBrkLbl: 'TRAVAGEM & TEMPERATURA',
    mDiffLbl: 'DIFERENCIAL & CURVA',
    mMassLbl: 'PESO & DIMENSÕES',
    effPrefix: 'Eficiência',
    fadeWord: 'Fade',
    latWord: 'Lateral',
    launchWord: 'Arranque',
    unsprungWord: 'Não suspenso',
    frontShort: 'F',
    rearShort: 'T',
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
    runOn: '⏸ Pause Rollers',
    runOff: '▶ Spin Rollers',
    brakeActive: '🔥 Braking...',
    brakeIdle: '🛑 Test Brakes',
    telSpeedLbl: 'ROLLERS',
    telLaunchLbl: 'LAUNCH GRIP',
    telBrakeLbl: '100–0 KM/H',
    telLatLbl: 'LATERAL GRIP',
    panelTitle: 'CHASSIS DYNAMICS',
    barLaunch: 'Launch / Traction',
    barBrake: 'Braking Decel',
    barCorner: 'Lateral Cornering',
    barFade: 'Brake Fade Resistance',
    pageTitles: [
      '1 · CHASSIS DIMENSIONS & BALANCE',
      '2 · DRIVETRAIN & SHAFTS',
      '3 · DIFFERENTIAL & INTERNALS',
      '4 · BRAKE SYSTEM',
      '5 · SUSPENSION & RIDE HEIGHT',
      '6 · FINE TUNER · AI',
    ],
    liveBadge: '3D MODEL LIVE',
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
    lblSuspType: 'SUSPENSION TYPE',
    lblSuspMat: 'ARMS & SPRING MATERIAL',
    lblRideHeight: 'RIDE HEIGHT',
    mDtLbl: 'DRIVETRAIN & ENGINE',
    mBrkLbl: 'BRAKING & THERMAL',
    mDiffLbl: 'DIFF & CORNERING',
    mMassLbl: 'MASS & DIMENSIONS',
    effPrefix: 'Efficiency',
    fadeWord: 'Fade',
    latWord: 'Lateral',
    launchWord: 'Launch',
    unsprungWord: 'Unsprung',
    frontShort: 'F',
    rearShort: 'R',
  },
} as const;

export function createChassisController(hooks: {
  onShowLauncher: () => void;
  onBackToEngine: () => void;
  getActiveEngineSnapshot?: () => EngineSnapshot | null;
  onStateUpdated?: () => void;
  onPageChanged?: () => void;
}): ChassisController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const canvas = byId<HTMLCanvasElement>('chassis-3d-canvas');
  const configBar = byId<HTMLElement>('chassis-widget-3');
  const telWidget = byId<HTMLElement>('widget-chassis-tel');
  const metricsStrip = byId<HTMLElement>('chassis-metrics-strip');
  const btnBackMotorTop = byId<HTMLButtonElement>('chassis-btn-back-motor');
  const btnBackMotorBottom = byId<HTMLButtonElement>('chassis-btn-bottom-back-motor');
  const btnBackLauncher = byId<HTMLButtonElement>('chassis-btn-back-launcher');
  const btnCutaway = byId<HTMLButtonElement>('chassis-btn-3d-cutaway');
  const btnExploded = byId<HTMLButtonElement>('chassis-btn-3d-exploded');
  const btnAutoRotate = byId<HTMLButtonElement>('chassis-btn-3d-autorotate');
  const btnResetView = byId<HTMLButtonElement>('chassis-btn-3d-reset');
  const btnRun = byId<HTMLButtonElement>('chassis-btn-run');
  const btnBrake = byId<HTMLButtonElement>('chassis-btn-brake');

  const btnPagePrev = byId<HTMLButtonElement>('chassis-btn-page-prev');
  const btnPageNext = byId<HTMLButtonElement>('chassis-btn-page-next');
  const pageDotBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-chassis-page]')
  );
  const pagePanes = Array.from(
    document.querySelectorAll<HTMLElement>('[data-chassis-pane]')
  );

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
  const selectSuspType = byId<HTMLSelectElement>('chassis-select-susp-type');
  const selectSuspMat = byId<HTMLSelectElement>('chassis-select-susp-mat');
  const rangeRideHeight = byId<HTMLInputElement>('chassis-range-ride-height');

  let currentLang: AppLang = appState.appLang || 'pt';
  let currentPage = 0;
  let rollersRunning = true;
  let brakingActive = false;
  let wheelSpeedKmh = 80;
  let brakeHeat = 0;

  function isChassisActive(): boolean {
    return appState.activePowertrainMode === 'chassis';
  }

  const viewer = canvas
    ? new Chassis3DViewer(canvas, {
        isActiveMode: isChassisActive,
        isRollRunning: () => rollersRunning,
        isBraking: () => brakingActive,
        getWheelSpeedKmh: () => wheelSpeedKmh,
        getBrakeHeat: () => brakeHeat,
        onTick: (dt) => {
          const metrics = computeChassisMetrics(appState.getChassisConfig());
          if (brakingActive) {
            wheelSpeedKmh = Math.max(0, wheelSpeedKmh - metrics.brakeDecelG * 35.3 * dt);
            brakeHeat = Math.min(
              1,
              brakeHeat +
                dt * (wheelSpeedKmh > 10 ? 0.95 : 0.25) * (1.2 - metrics.thermalFadeResistancePct / 150)
            );
          } else {
            const targetKmh = rollersRunning ? 85 : 0;
            wheelSpeedKmh += (targetKmh - wheelSpeedKmh) * Math.min(1, dt * 3.5);
            const coolRate = (metrics.thermalFadeResistancePct / 100) * 0.55;
            brakeHeat = Math.max(0, brakeHeat - dt * (0.28 + coolRate));
          }
          const speedEl = byId<HTMLElement>('chassis-tel-speed');
          if (speedEl) speedEl.textContent = `${Math.round(wheelSpeedKmh)} km/h`;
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
      alwaysAllowExploded: true,
    });
  }

  function setPage(pageIdx: number) {
    const next = Math.max(0, Math.min(5, pageIdx));
    const dir = next < currentPage ? 'prev' : 'next';
    currentPage = next;
    if (configBar) configBar.dataset.pageDir = dir;

    const t = CHASSIS_I18N[currentLang];
    const titleEl = byId<HTMLElement>('chassis-cfg-page-title');
    if (titleEl) titleEl.textContent = t.pageTitles[currentPage];

    pagePanes.forEach((pane) => {
      const pIdx = Number(pane.getAttribute('data-chassis-pane'));
      pane.classList.toggle('ativo', pIdx === currentPage);
    });
    pageDotBtns.forEach((dot) => {
      const pIdx = Number(dot.getAttribute('data-chassis-page'));
      const active = pIdx === currentPage;
      dot.classList.toggle('ativo', active);
      dot.setAttribute('aria-current', active ? 'page' : 'false');
    });
    if (btnPagePrev) btnPagePrev.disabled = currentPage <= 0;
    if (btnPageNext) btnPageNext.disabled = currentPage >= 5;

    const isFineTunerPage = currentPage === 5;
    if (telWidget) telWidget.hidden = isFineTunerPage;
    if (metricsStrip) metricsStrip.hidden = isFineTunerPage;
    if (isChassisActive()) {
      document.body.classList.toggle('fine-tuner-page-open', isFineTunerPage);
      if (isFineTunerPage && !appState.isFineTunerEnabled()) {
        appState.setFineTunerEnabled(true);
      }
    }
    hooks.onPageChanged?.();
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
    populateSelect(selectDtType, DRIVETRAIN_TYPE_SPECS, cfg.drivetrain_type);
    populateSelect(selectDtMat, DRIVETRAIN_MATERIAL_SPECS, cfg.drivetrain_material);
    populateSelect(selectEngPos, ENGINE_POSITION_SPECS, cfg.engine_position);
    populateSelect(selectDiffType, DIFF_TYPE_SPECS, cfg.diff_type);
    populateSelect(selectDiffMat, DIFF_MATERIAL_SPECS, cfg.diff_material);
    populateSelect(selectBrkType, BRAKE_TYPE_SPECS, cfg.brake_type);
    populateSelect(selectBrkMat, BRAKE_MATERIAL_SPECS, cfg.brake_material);
    populatePistonsSelect(selectBrkFrontPistons, cfg.brake_front_pistons);
    populatePistonsSelect(selectBrkRearPistons, cfg.brake_rear_pistons);
    populateSelect(selectSuspType, SUSPENSION_TYPE_SPECS, cfg.suspension_type);
    populateSelect(selectSuspMat, SUSPENSION_MATERIAL_SPECS, cfg.suspension_material);
    if (rangeWheelbase) rangeWheelbase.value = String(cfg.wheelbase_mm);
    if (rangeTrackWidth) rangeTrackWidth.value = String(cfg.track_width_mm);
    if (rangeWeightBal) rangeWeightBal.value = String(cfg.weight_balance_front_pct);
    if (rangeBrakeFront) rangeBrakeFront.value = String(cfg.brake_front_size_mm);
    if (rangeBrakeRear) rangeBrakeRear.value = String(cfg.brake_rear_size_mm);
    if (rangeRideHeight) rangeRideHeight.value = String(cfg.ride_height_mm);
  }

  function setBar(id: string, pct: number) {
    const el = byId<HTMLElement>(id);
    if (el) el.style.width = `${Math.max(8, Math.min(100, Math.round(pct)))}%`;
  }

  function syncTelemetryAndCards() {
    const cfg = appState.getChassisConfig();
    const m = computeChassisMetrics(cfg);
    const t = CHASSIS_I18N[currentLang];
    const isEn = currentLang === 'en';

    const setTxt = (id: string, val: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = val;
    };

    const signKg = (v: number) => `${v > 0 ? '+' : v < 0 ? '' : '±'}${v.toFixed(1)} kg`;
    const signMm = (v: number) => `${v > 0 ? '+' : ''}${v} mm`;
    const balStr = `${cfg.weight_balance_front_pct}% ${t.frontShort} / ${100 - cfg.weight_balance_front_pct}% ${t.rearShort}`;

    setTxt('chassis-val-wheelbase', `${cfg.wheelbase_mm} mm`);
    setTxt('chassis-val-track-width', `${cfg.track_width_mm} mm`);
    setTxt('chassis-val-weight-balance', balStr);
    setTxt('chassis-val-brake-front', `${cfg.brake_front_size_mm} mm`);
    setTxt('chassis-val-brake-rear', `${cfg.brake_rear_size_mm} mm`);
    setTxt('chassis-val-ride-height', signMm(cfg.ride_height_mm));
    if (rangeWheelbase) rangeWheelbase.value = String(cfg.wheelbase_mm);
    if (rangeTrackWidth) rangeTrackWidth.value = String(cfg.track_width_mm);
    if (rangeWeightBal) rangeWeightBal.value = String(cfg.weight_balance_front_pct);
    if (rangeBrakeFront) rangeBrakeFront.value = String(cfg.brake_front_size_mm);
    if (rangeBrakeRear) rangeBrakeRear.value = String(cfg.brake_rear_size_mm);
    if (rangeRideHeight) rangeRideHeight.value = String(cfg.ride_height_mm);

    setTxt('chassis-mass-dt', `${m.componentMassKg.drivetrain.toFixed(1)} kg`);
    setTxt('chassis-mass-diff', `${m.componentMassKg.diff.toFixed(1)} kg`);
    setTxt('chassis-mass-brk', `${m.componentMassKg.brakes.toFixed(1)} kg`);
    setTxt('chassis-mass-susp', `${m.componentMassKg.suspension.toFixed(1)} kg`);

    setTxt(
      'chassis-note-dt',
      isEn ? DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type].noteEn : DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type].notePt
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
      isEn ? SUSPENSION_TYPE_SPECS[cfg.suspension_type].noteEn : SUSPENSION_TYPE_SPECS[cfg.suspension_type].notePt
    );

    setTxt('chassis-tel-speed', `${Math.round(wheelSpeedKmh)} km/h`);
    setTxt('chassis-tel-launch', `×${m.launchGripMult.toFixed(2)}`);
    setTxt('chassis-tel-brake', `${m.brakeDistance100To0M.toFixed(1)} m`);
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

    setTxt('chassis-m-val-dt', `${cfg.drivetrain_type} · ${balStr}`);
    setTxt(
      'chassis-m-sub-dt',
      `${t.effPrefix} ${(m.drivetrainEfficiency * 100).toFixed(1)}% · ${m.drivetrainLossPct.toFixed(1)}%`
    );
    setTxt(
      'chassis-m-val-brk',
      `${m.brakeDistance100To0M.toFixed(1)} m · ${cfg.brake_front_pistons}/${cfg.brake_rear_pistons}P`
    );
    setTxt(
      'chassis-m-sub-brk',
      `${cfg.brake_front_size_mm}/${cfg.brake_rear_size_mm}mm · ${m.brakeDecelG.toFixed(2)}G · ${t.fadeWord} ${m.thermalFadeResistancePct}%`
    );
    setTxt('chassis-m-val-diff', `×${m.lateralGripMult.toFixed(2)} ${t.latWord}`);
    setTxt('chassis-m-sub-diff', `${t.launchWord} ×${m.launchGripMult.toFixed(2)}`);
    setTxt('chassis-m-val-mass', signKg(m.totalWeightDeltaKg));
    setTxt(
      'chassis-m-sub-mass',
      `${t.unsprungWord} ${signKg(m.unsprungWeightDeltaKg)} · ${cfg.wheelbase_mm}×${cfg.track_width_mm}`
    );

    if (btnRun) {
      btnRun.classList.toggle('ativo', rollersRunning);
      btnRun.setAttribute('aria-pressed', rollersRunning ? 'true' : 'false');
      btnRun.textContent = rollersRunning ? t.runOn : t.runOff;
    }
    if (btnBrake) {
      btnBrake.classList.toggle('ativo', brakingActive);
      btnBrake.setAttribute('aria-pressed', brakingActive ? 'true' : 'false');
      btnBrake.textContent = brakingActive ? t.brakeActive : t.brakeIdle;
    }
  }

  function applyLanguage() {
    const t = CHASSIS_I18N[currentLang];
    const setTxt = (id: string, val: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = val;
    };
    setTxt('chassis-btn-back-motor', t.backMotor);
    setTxt('chassis-btn-bottom-back-motor', t.backMotor);
    setTxt('chassis-btn-back-launcher', t.backLauncher);
    setTxt('chassis-btn-3d-autorotate', t.autoRotate);
    setTxt('chassis-btn-3d-reset', t.resetView);
    setTxt('chassis-cfg-live-badge', t.liveBadge);
    setTxt('chassis-tel-title', t.panelTitle);
    setTxt('chassis-bar-lbl-launch', t.barLaunch);
    setTxt('chassis-bar-lbl-brake', t.barBrake);
    setTxt('chassis-bar-lbl-corner', t.barCorner);
    setTxt('chassis-bar-lbl-fade', t.barFade);
    setTxt('chassis-lbl-tel-speed', t.telSpeedLbl);
    setTxt('chassis-lbl-tel-launch', t.telLaunchLbl);
    setTxt('chassis-lbl-tel-brake', t.telBrakeLbl);
    setTxt('chassis-lbl-tel-lat', t.telLatLbl);
    setTxt('chassis-cfg-page-title', t.pageTitles[currentPage]);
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
    setTxt('chassis-lbl-susp-type', t.lblSuspType);
    setTxt('chassis-lbl-susp-mat', t.lblSuspMat);
    setTxt('chassis-lbl-ride-height', t.lblRideHeight);
    setTxt('chassis-m-lbl-dt', t.mDtLbl);
    setTxt('chassis-m-lbl-brk', t.mBrkLbl);
    setTxt('chassis-m-lbl-diff', t.mDiffLbl);
    setTxt('chassis-m-lbl-mass', t.mMassLbl);

    if (btnCutaway && viewer) {
      btnCutaway.textContent = viewer.cutaway ? t.cutawayOn : t.cutawayOff;
    }
    explodedHandle?.syncUI();
    populateAllSelects(appState.getChassisConfig());
    syncTelemetryAndCards();
  }

  function applyConfigUpdate(patch: Partial<ChassisConfig>) {
    const next = appState.setChassisConfig(patch);
    viewer?.setConfig(next);
    syncTelemetryAndCards();
    hooks.onStateUpdated?.();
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
    const onBF = () => applyConfigUpdate({ brake_front_size_mm: Number(rangeBrakeFront.value) });
    rangeBrakeFront.addEventListener('input', onBF);
    rangeBrakeFront.addEventListener('change', onBF);
  }
  if (rangeBrakeRear) {
    const onBR = () => applyConfigUpdate({ brake_rear_size_mm: Number(rangeBrakeRear.value) });
    rangeBrakeRear.addEventListener('input', onBR);
    rangeBrakeRear.addEventListener('change', onBR);
  }
  selectSuspType?.addEventListener('change', () => {
    const st = selectSuspType.value as SuspensionType;
    const defaultH = SUSPENSION_TYPE_SPECS[st]?.rideHeightMm ?? -15;
    applyConfigUpdate({ suspension_type: st, ride_height_mm: defaultH });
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

  btnPagePrev?.addEventListener('click', () => setPage(currentPage - 1));
  btnPageNext?.addEventListener('click', () => setPage(currentPage + 1));
  pageDotBtns.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = Number(dot.getAttribute('data-chassis-page'));
      if (Number.isFinite(idx)) setPage(idx);
    });
  });

  btnBackMotorTop?.addEventListener('click', () => hooks.onBackToEngine());
  btnBackMotorBottom?.addEventListener('click', () => hooks.onBackToEngine());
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

  btnRun?.addEventListener('click', () => {
    rollersRunning = !rollersRunning;
    if (!rollersRunning) brakingActive = false;
    syncTelemetryAndCards();
  });

  btnBrake?.addEventListener('click', () => {
    brakingActive = !brakingActive;
    if (brakingActive) {
      rollersRunning = true;
      wheelSpeedKmh = Math.max(wheelSpeedKmh, 130);
    }
    syncTelemetryAndCards();
  });

  window.addEventListener('resize', () => {
    if (isChassisActive()) viewer?.resize();
  });

  applyLanguage();
  setPage(0);

  return {
    activate(lang: AppLang) {
      currentLang = lang === 'en' ? 'en' : 'pt';
      const cfg = appState.getChassisConfig();
      if (viewer) {
        viewer.config = { ...cfg };
        viewer.engineSnapshot = hooks.getActiveEngineSnapshot?.() || null;
        viewer.rebuildScene();
      }
      if (!appState.isFineTunerEnabled() && currentPage === 5) {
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
      brakingActive = false;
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
      viewer.engineSnapshot = hooks.getActiveEngineSnapshot?.() || viewer.engineSnapshot;
      viewer.rebuildScene();
      viewer.resize();
      viewer._needsRender = true;
    },
  };
}
