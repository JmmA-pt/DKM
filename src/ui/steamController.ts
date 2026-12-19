import { engineAudio } from '../audio/engineAudio';
import { bindDynoCanvasHover, drawDynoChart, triggerDynoDrawIn } from '../charts/dynoChart';
import { SteamMotor3DViewer } from '../graphics/steamViewer';
import { STEAM_I18N } from '../i18n/steam';
import {
  clampSteamConfig,
  computeSteamDyno,
  getDefaultSteamConfig,
  getSteamFlywheelInertia,
  STEAM_ENGINE_TYPE_ORDER,
  STEAM_ENGINE_TYPE_SPECS,
} from '../physics/steamPhysics';
import { formatPowerStr, formatTorqueStr, sampleDynoAtRpm } from '../physics/units';
import { appState } from '../state/appState';
import type {
  ActiveModeController,
  AppLang,
  EngineSnapshot,
  SteamBoilerType,
  SteamCondenserType,
  SteamConfig,
  SteamDynoResult,
  SteamEngineSim,
  SteamEngineTypeId,
  SteamFlywheelType,
  SteamFuelType,
  SteamGovernorType,
  SteamIndicatorPoint,
  SteamSuperheatLevel,
  SteamValveGearType,
} from '../types/powertrain';
import { bindExplodedAndHoverControls, type ExplodedInspectHandle } from './partInspect';
import { triggerEngineStartPulse } from './redlineVisual';
import { createTachometerGauge } from './tachometerGauge';
import { evaluateSteamStartupStep } from '../physics/engineStartup';

export interface SteamController extends ActiveModeController {
  activate(lang: AppLang): void;
  setPage(pageIdx: number): void;
}

function drawPvIndicatorChart(
  canvas: HTMLCanvasElement | null,
  loop: SteamIndicatorPoint[],
  pMaxBar: number
): void {
  if (!canvas || !canvas.parentElement) return;
  const rect = canvas.parentElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const perfOn = appState.isPerfEnabled();
  const dpr = Math.min(window.devicePixelRatio || 1, perfOn ? 1 : 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  const cw = rect.width;
  const ch = rect.height;
  ctx.clearRect(0, 0, cw, ch);

  const padL = 28;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const pw = Math.max(40, cw - padL - padR);
  const ph = Math.max(40, ch - padT - padB);
  const maxP = Math.max(3, pMaxBar * 1.15);

  const xOf = (v: number) => padL + Math.max(0, Math.min(1, v)) * pw;
  const yOf = (p: number) => padT + ph - (Math.max(0, Math.min(maxP, p)) / maxP) * ph;

  ctx.strokeStyle = 'rgba(212, 155, 75, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const gy = padT + (ph * i) / 3;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + pw, gy);
    ctx.stroke();
  }

  ctx.font = '600 8.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#b49a74';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(maxP)}b`, padL - 4, padT + 7);
  ctx.fillText('0', padL - 4, padT + ph);
  ctx.textAlign = 'center';
  ctx.fillText('V (0 → 100%)', padL + pw * 0.5, ch - 4);

  if (loop.length > 2) {
    ctx.beginPath();
    loop.forEach((pt, idx) => {
      const x = xOf(pt.vNorm);
      const y = yOf(pt.pBar);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(212, 155, 75, 0.20)';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
}

export function createSteamController(onShowLauncher: () => void): SteamController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const btnBackLauncher = byId<HTMLButtonElement>('steam-btn-back-launcher');
  const btnCutaway = byId<HTMLButtonElement>('steam-btn-3d-cutaway');
  const btnExploded = byId<HTMLButtonElement>('steam-btn-3d-exploded');
  const btnAutoRotate = byId<HTMLButtonElement>('steam-btn-3d-autorotate');
  const btnResetView = byId<HTMLButtonElement>('steam-btn-3d-reset');

  const dashboardMain = byId<HTMLElement>('steam-dashboard-main');
  const widgetDyno = byId<HTMLElement>('steam-widget-dyno');
  const typesListEl = byId<HTMLElement>('steam-types-list');

  const cfgPageTitle = byId<HTMLElement>('steam-cfg-page-title');
  const btnPagePrev = byId<HTMLButtonElement>('steam-btn-page-prev');
  const btnPageNext = byId<HTMLButtonElement>('steam-btn-page-next');
  const pageDots = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-steam-page]'));
  const pagePanes = Array.from(document.querySelectorAll<HTMLElement>('[data-steam-page-pane]'));

  const selectBoiler = byId<HTMLSelectElement>('steam-select-boiler');
  const selectFuel = byId<HTMLSelectElement>('steam-select-fuel');
  const inputPressure = byId<HTMLInputElement>('steam-input-pressure');
  const rangePressure = byId<HTMLInputElement>('steam-range-pressure');
  const selectSuperheat = byId<HTMLSelectElement>('steam-select-superheat');
  const selectCondenser = byId<HTMLSelectElement>('steam-select-condenser');

  const selectCylinders = byId<HTMLSelectElement>('steam-select-cylinders');
  const selectActing = byId<HTMLSelectElement>('steam-select-acting');
  const inputBore = byId<HTMLInputElement>('steam-input-bore');
  const inputStroke = byId<HTMLInputElement>('steam-input-stroke');
  const selectValveGear = byId<HTMLSelectElement>('steam-select-valve-gear');
  const inputCutoff = byId<HTMLInputElement>('steam-input-cutoff');
  const rangeCutoff = byId<HTMLInputElement>('steam-range-cutoff');

  const selectFlywheel = byId<HTMLSelectElement>('steam-select-flywheel');
  const selectGovernor = byId<HTMLSelectElement>('steam-select-governor');
  const inputMaxRpm = byId<HTMLInputElement>('steam-input-max-rpm');
  const selectReverser = byId<HTMLSelectElement>('steam-select-reverser');
  const cfgWarning = byId<HTMLElement>('steam-cfg-warning');

  const btnPower = byId<HTMLButtonElement>('steam-btn-power');
  const btnPowerLbl = byId<HTMLElement>('steam-btn-power-label');
  const throttleWrap = byId<HTMLElement>('steam-throttle-wrap');
  const rangeThrottle = byId<HTMLInputElement>('steam-range-throttle');
  const throttlePctVal = byId<HTMLElement>('steam-throttle-pct-value');
  const btnSlowMo = byId<HTMLButtonElement>('steam-btn-slow-mo');
  const btnSlowMoLbl = byId<HTMLElement>('steam-btn-slow-mo-label');
  const btnWhistle = byId<HTMLButtonElement>('steam-btn-whistle');

  const telemetryRpmPill = byId<HTMLElement>('steam-telemetry-rpm-pill');
  const liveRpmVal = byId<HTMLElement>('steam-live-rpm-value');
  const livePressureVal = byId<HTMLElement>('steam-live-pressure-value');
  const liveCutoffVal = byId<HTMLElement>('steam-live-cutoff-value');
  const livePowerVal = byId<HTMLElement>('steam-live-power-value');
  const liveTorqueVal = byId<HTMLElement>('steam-live-torque-value');

  const dynoCanvas = byId<HTMLCanvasElement>('steam-dyno-canvas');
  const pvCanvas = byId<HTMLCanvasElement>('steam-pv-canvas');
  const dynoPeakBadge = byId<HTMLElement>('steam-dyno-peak-badge');
  const dynoLiveReadout = byId<HTMLElement>('steam-dyno-live-readout');
  const btnUnitToggle = byId<HTMLButtonElement>('steam-btn-unit-toggle');
  const tachGauge = createTachometerGauge(telemetryRpmPill);

  const statMep = byId<HTMLElement>('steam-stat-mep');
  const statIndicated = byId<HTMLElement>('steam-stat-indicated');
  const statEff = byId<HTMLElement>('steam-stat-eff');
  const statSteamFlow = byId<HTMLElement>('steam-stat-flow');
  const statFuel = byId<HTMLElement>('steam-stat-fuel');
  const statPistonSpeed = byId<HTMLElement>('steam-stat-piston');

  let currentLang: AppLang = appState.appLang || 'pt';
  let currentCfg: SteamConfig = getDefaultSteamConfig('locomotive');
  let lastDyno: SteamDynoResult = computeSteamDyno(currentCfg);
  let viewer: SteamMotor3DViewer | null = null;
  let inspectHandle: ExplodedInspectHandle | null = null;
  let currentPageIdx = 0;
  let steamStartAt = 0;

  const sim: SteamEngineSim = {
    on: false,
    throttlePct: 0,
    spaceHeld: false,
    preSpaceThrottlePct: 0,
    currentRpm: 0,
    idleRpm: 18,
    maxRpm: currentCfg.max_rpm,
    liveBoilerBar: currentCfg.boiler_pressure_bar,
    slowMo: 1,
    unitMode: 'metric',
    dynoPoints: lastDyno.dynoPoints,
    peakPowerKw: lastDyno.peakPowerKw,
    peakPowerRpm: lastDyno.peakPowerRpm,
    peakTorqueNm: lastDyno.peakTorqueNm,
    peakTorqueRpm: lastDyno.peakTorqueRpm,
    hoverRpm: null,
  };

  function setActivePage(pageIdx: number) {
    const prevPageIdx = currentPageIdx;
    const total = Math.max(1, pagePanes.length);
    currentPageIdx = Math.max(0, Math.min(total - 1, pageIdx));
    if (currentPageIdx !== prevPageIdx) {
      cfgPageTitle?.closest('.config-bar-inferior')?.setAttribute(
        'data-page-dir',
        currentPageIdx > prevPageIdx ? 'next' : 'prev'
      );
    }
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    const showDyno = currentPageIdx === 3;

    pagePanes.forEach((p, idx) => {
      p.classList.toggle('ativo', idx === currentPageIdx);
    });
    pageDots.forEach((dot, idx) => {
      const active = idx === currentPageIdx;
      dot.classList.toggle('ativo', active);
      dot.setAttribute('aria-current', active ? 'page' : 'false');
    });
    if (btnPagePrev) btnPagePrev.disabled = currentPageIdx <= 0;
    if (btnPageNext) btnPageNext.disabled = currentPageIdx >= total - 1;
    if (cfgPageTitle) {
      cfgPageTitle.textContent = t.pageTitles[currentPageIdx] || t.pageTitles[0];
    }

    if (dashboardMain) {
      dashboardMain.classList.toggle('dyno-hidden', !showDyno);
    }
    if (widgetDyno) {
      widgetDyno.hidden = !showDyno;
    }
    if (appState.activePowertrainMode === 'steam') {
      document.body.classList.toggle('dyno-panel-visible', showDyno);
    }
    viewer?.setRightPanelVisible(showDyno, false);
    if (showDyno) {
      if (currentPageIdx === 3 && prevPageIdx !== 3) {
        triggerDynoDrawIn(dynoCanvas);
      }
      redrawCharts();
      requestAnimationFrame(() => redrawCharts());
    }
  }

  function renderTypeCards() {
    if (!typesListEl) return;
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    typesListEl.innerHTML = '';

    for (const typeId of STEAM_ENGINE_TYPE_ORDER) {
      const entry = t.types[typeId];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'steam-type-card';
      if (currentCfg.engine_type === typeId) {
        card.classList.add('is-selected');
      }

      const head = document.createElement('div');
      head.className = 'steam-type-card-head';

      const nameEl = document.createElement('span');
      nameEl.className = 'steam-type-name';
      nameEl.textContent = entry.name;

      const badgeEl = document.createElement('span');
      badgeEl.className = 'steam-type-badge';
      badgeEl.textContent = entry.badge;

      head.append(nameEl, badgeEl);

      const descEl = document.createElement('div');
      descEl.className = 'steam-type-desc';
      descEl.textContent = entry.desc;

      const specsEl = document.createElement('div');
      specsEl.className = 'steam-type-specs';
      specsEl.textContent = `${entry.era} · ${entry.specs}`;

      card.append(head, descEl, specsEl);
      card.addEventListener('click', () => {
        selectEngineType(typeId);
      });
      typesListEl.appendChild(card);
    }
  }

  function syncFormFromConfig() {
    if (selectBoiler) selectBoiler.value = currentCfg.boiler_type;
    if (selectFuel) selectFuel.value = currentCfg.fuel_type;
    if (inputPressure) inputPressure.value = currentCfg.boiler_pressure_bar.toFixed(1);
    if (rangePressure) rangePressure.value = currentCfg.boiler_pressure_bar.toFixed(1);
    if (selectSuperheat) selectSuperheat.value = currentCfg.superheat;
    if (selectCondenser) selectCondenser.value = currentCfg.condenser;

    if (selectCylinders) selectCylinders.value = String(currentCfg.cylinders);
    if (selectActing) selectActing.value = currentCfg.acting;
    if (inputBore) inputBore.value = String(currentCfg.bore_mm);
    if (inputStroke) inputStroke.value = String(currentCfg.stroke_mm);
    if (selectValveGear) selectValveGear.value = currentCfg.valve_gear;
    if (inputCutoff) inputCutoff.value = String(currentCfg.cutoff_pct);
    if (rangeCutoff) rangeCutoff.value = String(currentCfg.cutoff_pct);

    if (selectFlywheel) selectFlywheel.value = currentCfg.flywheel;
    if (selectGovernor) selectGovernor.value = currentCfg.governor;
    if (inputMaxRpm) inputMaxRpm.value = String(currentCfg.max_rpm);
    if (selectReverser) selectReverser.value = currentCfg.reverser;
  }

  function selectEngineType(typeId: SteamEngineTypeId) {
    currentCfg = getDefaultSteamConfig(typeId);
    syncFormFromConfig();
    renderTypeCards();
    updateSimulationAndRender();
  }

  function readConfigFromForm(): SteamConfig {
    return clampSteamConfig({
      engine_type: currentCfg.engine_type,
      boiler_type: (selectBoiler?.value as SteamBoilerType) || currentCfg.boiler_type,
      fuel_type: (selectFuel?.value as SteamFuelType) || currentCfg.fuel_type,
      boiler_pressure_bar: parseFloat(inputPressure?.value || String(currentCfg.boiler_pressure_bar)),
      superheat: (selectSuperheat?.value as SteamSuperheatLevel) || currentCfg.superheat,
      condenser: (selectCondenser?.value as SteamCondenserType) || currentCfg.condenser,
      cylinders: parseInt(selectCylinders?.value || String(currentCfg.cylinders), 10),
      acting: (selectActing?.value as SteamConfig['acting']) || currentCfg.acting,
      bore_mm: parseFloat(inputBore?.value || String(currentCfg.bore_mm)),
      stroke_mm: parseFloat(inputStroke?.value || String(currentCfg.stroke_mm)),
      valve_gear: (selectValveGear?.value as SteamValveGearType) || currentCfg.valve_gear,
      cutoff_pct: parseInt(inputCutoff?.value || String(currentCfg.cutoff_pct), 10),
      flywheel: (selectFlywheel?.value as SteamFlywheelType) || currentCfg.flywheel,
      governor: (selectGovernor?.value as SteamGovernorType) || currentCfg.governor,
      max_rpm: parseInt(inputMaxRpm?.value || String(currentCfg.max_rpm), 10),
      reverser: (selectReverser?.value as 'forward' | 'reverse') || 'forward',
    });
  }

  function redrawCharts() {
    if (currentPageIdx !== 3) return;
    drawDynoChart(dynoCanvas, sim, { zeroStartsAtZero: true });
    drawPvIndicatorChart(pvCanvas, lastDyno.indicatorLoop, currentCfg.boiler_pressure_bar + 1.013);
  }

  function updateTelemetryUI() {
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    const sample = sim.on
      ? sampleDynoAtRpm(sim.dynoPoints, sim.currentRpm, true)
      : { powerKw: 0, torqueNm: 0 };

    const setIfChanged = (el: HTMLElement | null, val: string) => {
      if (el && el.textContent !== val) el.textContent = val;
    };
    setIfChanged(liveRpmVal, `${Math.round(sim.currentRpm)} RPM`);
    setIfChanged(livePressureVal, `${sim.liveBoilerBar.toFixed(1)} bar`);
    setIfChanged(liveCutoffVal, `${currentCfg.cutoff_pct}%`);
    setIfChanged(livePowerVal, formatPowerStr(sample.powerKw, sim.unitMode));
    setIfChanged(liveTorqueVal, formatTorqueStr(sample.torqueNm, sim.unitMode));
    tachGauge.update(sim.currentRpm, sim.maxRpm, sim.on);

    if (dynoLiveReadout) {
      let nextReadout = t.steamOffReadout;
      if (sim.hoverRpm !== null) {
        const hs = sampleDynoAtRpm(sim.dynoPoints, sim.hoverRpm, true);
        nextReadout = `${Math.round(sim.hoverRpm)} RPM · ${formatPowerStr(
          hs.powerKw,
          sim.unitMode
        )} · ${formatTorqueStr(hs.torqueNm, sim.unitMode)}`;
      } else if (sim.on) {
        nextReadout = `${Math.round(sim.currentRpm)} RPM · ${formatPowerStr(
          sample.powerKw,
          sim.unitMode
        )}`;
      }
      if (dynoLiveReadout.textContent !== nextReadout) dynoLiveReadout.textContent = nextReadout;
    }
  }

  function updateSimulationAndRender() {
    currentCfg = readConfigFromForm();
    if (inputBore && document.activeElement !== inputBore) inputBore.value = String(currentCfg.bore_mm);
    if (inputStroke && document.activeElement !== inputStroke) inputStroke.value = String(currentCfg.stroke_mm);
    if (inputMaxRpm && document.activeElement !== inputMaxRpm) inputMaxRpm.value = String(currentCfg.max_rpm);
    lastDyno = computeSteamDyno(currentCfg);

    const spec = STEAM_ENGINE_TYPE_SPECS[currentCfg.engine_type];
    sim.maxRpm = currentCfg.max_rpm;
    sim.idleRpm = Math.max(8, Math.round(spec.minRpm * 0.85));
    sim.liveBoilerBar = currentCfg.boiler_pressure_bar;
    sim.dynoPoints = lastDyno.dynoPoints;
    sim.peakPowerKw = lastDyno.peakPowerKw;
    sim.peakPowerRpm = lastDyno.peakPowerRpm;
    sim.peakTorqueNm = lastDyno.peakTorqueNm;
    sim.peakTorqueRpm = lastDyno.peakTorqueRpm;

    if (dynoPeakBadge) {
      dynoPeakBadge.textContent = `${formatPowerStr(lastDyno.peakPowerKw, sim.unitMode)} · ${formatTorqueStr(
        lastDyno.peakTorqueNm,
        sim.unitMode
      )}`;
    }
    if (statMep) statMep.textContent = `${lastDyno.mepBar.toFixed(2)} bar`;
    if (statIndicated) statIndicated.textContent = formatPowerStr(lastDyno.indicatedPowerKw, sim.unitMode);
    if (statEff) statEff.textContent = `${lastDyno.thermalEffPct.toFixed(1)}%`;
    if (statSteamFlow) statSteamFlow.textContent = `${lastDyno.steamFlowKgH} kg/h`;
    if (statFuel) statFuel.textContent = `${lastDyno.fuelKgH} kg/h`;
    if (statPistonSpeed) statPistonSpeed.textContent = `${lastDyno.pistonSpeedMs.toFixed(1)} m/s`;

    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    if (cfgWarning) {
      if (lastDyno.warningKeys.length > 0) {
        cfgWarning.textContent = lastDyno.warningKeys
          .map((k) => t.warnings[k] || k)
          .join(' · ');
        cfgWarning.hidden = false;
      } else {
        cfgWarning.hidden = true;
      }
    }

    viewer?.setConfig(currentCfg);
    updateTelemetryUI();
    redrawCharts();
  }

  function syncPowerUI() {
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    if (btnPower) {
      btnPower.classList.toggle('ligado', sim.on);
      btnPower.setAttribute('aria-pressed', String(sim.on));
    }
    if (btnPowerLbl) {
      btnPowerLbl.textContent = sim.on ? t.btnStopSteam : t.btnStartSteam;
    }
    if (throttleWrap) throttleWrap.classList.toggle('disabled', !sim.on);
    if (rangeThrottle) {
      rangeThrottle.disabled = !sim.on;
      rangeThrottle.value = String(Math.round(sim.throttlePct));
    }
    if (throttlePctVal) throttlePctVal.textContent = `${Math.round(sim.throttlePct)}%`;
  }

  function setSteamOn(on: boolean) {
    sim.on = on;
    if (on) {
      engineAudio.unlock();
      triggerEngineStartPulse(btnPower, throttleWrap);
      steamStartAt = sim.currentRpm < sim.idleRpm * 0.35 ? performance.now() : 0;
    } else {
      steamStartAt = 0;
      sim.throttlePct = 0;
      sim.spaceHeld = false;
      engineAudio.silence();
    }
    syncPowerUI();
  }

  function stepSteamSim(dt: number) {
    if (appState.activePowertrainMode !== 'steam') return;
    const inertiaMult = getSteamFlywheelInertia(currentCfg.flywheel);
    if (!sim.on || sim.throttlePct > 1) steamStartAt = 0;

    let targetRpm = sim.on
      ? sim.idleRpm + ((sim.maxRpm - sim.idleRpm) * Math.max(0, Math.min(100, sim.throttlePct))) / 100
      : 0;
    let responseRate = sim.on
      ? (sim.throttlePct > 10 ? 2.4 : 1.1) / inertiaMult
      : 0.75 / inertiaMult;
    let pressureDipBar = 0;

    if (sim.on && steamStartAt > 0) {
      const stStep = evaluateSteamStartupStep(Math.max(0, performance.now() - steamStartAt), {
        idleRpm: sim.idleRpm,
        maxRpm: sim.maxRpm,
        boilerBar: currentCfg.boiler_pressure_bar,
        inertiaMult,
      });
      if (stStep.active) {
        targetRpm = stStep.targetRpm;
        responseRate *= stStep.responseMult;
        pressureDipBar = stStep.pressureDipBar;
      } else {
        steamStartAt = 0;
      }
    }

    sim.currentRpm += (targetRpm - sim.currentRpm) * Math.min(1, dt * responseRate);
    if (!sim.on && sim.currentRpm < 0.4) sim.currentRpm = 0;

    const loadRatio = sim.on ? (sim.throttlePct / 100) * (currentCfg.cutoff_pct / 85) : 0;
    const targetBar = Math.max(0.4, currentCfg.boiler_pressure_bar * (1 - 0.10 * loadRatio) - pressureDipBar);
    sim.liveBoilerBar += (targetBar - sim.liveBoilerBar) * Math.min(1, dt * 1.8);

    engineAudio.updateSteam(currentCfg, sim);
    updateTelemetryUI();
  }

  function ensureViewer() {
    if (viewer) return;
    const canvas = byId<HTMLCanvasElement>('steam-3d-canvas');
    if (!canvas) return;
    viewer = new SteamMotor3DViewer(canvas, {
      isActiveMode: () => appState.activePowertrainMode === 'steam',
      isOn: () => sim.on,
      getCurrentRpm: () => sim.currentRpm,
      getMaxRpm: () => sim.maxRpm,
      getThrottlePct: () => sim.throttlePct,
      getSlowMo: () => sim.slowMo,
      onTick: (dt) => stepSteamSim(dt),
    });
    viewer.setConfig(currentCfg);

    inspectHandle = bindExplodedAndHoverControls({
      viewer,
      btnExploded,
      shellRootId: 'app-steam',
      alwaysAllowExploded: true,
      getLang: () => currentLang,
      getLabels: () => {
        const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
        return { on: t.explodedOn, off: t.explodedOff, title: t.explodedTitle };
      },
    });
  }

  function populateSelectLabels() {
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    const updateOpts = (sel: HTMLSelectElement | null, map: Record<string, string>) => {
      if (!sel) return;
      Array.from(sel.options).forEach((opt) => {
        if (map[opt.value]) opt.textContent = map[opt.value];
      });
    };
    updateOpts(selectBoiler, t.optBoiler);
    updateOpts(selectFuel, t.optFuel);
    updateOpts(selectSuperheat, t.optSuperheat);
    updateOpts(selectCondenser, t.optCondenser);
    updateOpts(selectActing, t.optActing);
    updateOpts(selectValveGear, t.optValveGear);
    updateOpts(selectFlywheel, t.optFlywheel);
    updateOpts(selectGovernor, t.optGovernor);
    if (selectReverser) {
      const fOpt = selectReverser.querySelector<HTMLOptionElement>('option[value="forward"]');
      const rOpt = selectReverser.querySelector<HTMLOptionElement>('option[value="reverse"]');
      if (fOpt) fOpt.textContent = t.reverserForward;
      if (rOpt) rOpt.textContent = t.reverserReverse;
    }
  }

  function applyLang(lang: AppLang) {
    currentLang = lang === 'en' ? 'en' : 'pt';
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    const setTxt = (id: string, val: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = val;
    };

    setTxt('steam-mode-pill', t.modePill);
    setTxt('steam-btn-back-launcher', t.backLauncher);
    if (btnPagePrev) btnPagePrev.title = t.prevPageTitle;
    if (btnPageNext) btnPageNext.title = t.nextPageTitle;
    setTxt('steam-btn-3d-cutaway', t.cutaway);
    setTxt('steam-btn-3d-autorotate', t.autoRotate);
    setTxt('steam-btn-3d-reset', t.resetView);
    setTxt('steam-settings-lbl', t.settings);

    setTxt('steam-win-dyno-title', t.winDynoTitle);

    setTxt('steam-lbl-boiler', t.lblBoilerType);
    setTxt('steam-lbl-fuel', t.lblFuelType);
    setTxt('steam-lbl-pressure', t.lblPressure);
    setTxt('steam-lbl-superheat', t.lblSuperheat);
    setTxt('steam-lbl-condenser', t.lblCondenser);
    setTxt('steam-lbl-cylinders', t.lblCylinders);
    setTxt('steam-lbl-acting', t.lblActing);
    setTxt('steam-lbl-bore', t.lblBore);
    setTxt('steam-lbl-stroke', t.lblStroke);
    setTxt('steam-lbl-valve-gear', t.lblValveGear);
    setTxt('steam-lbl-cutoff', t.lblCutoff);
    setTxt('steam-lbl-flywheel', t.lblFlywheel);
    setTxt('steam-lbl-governor', t.lblGovernor);
    setTxt('steam-lbl-max-rpm', t.lblMaxRpm);
    setTxt('steam-lbl-reverser', t.lblReverser);

    setTxt('steam-lbl-throttle', t.lblRegulator);
    setTxt('steam-btn-whistle-lbl', t.btnWhistle);
    setTxt('steam-lbl-tel-rpm', t.telRpm);
    setTxt('steam-lbl-tel-pressure', t.telPressure);
    setTxt('steam-lbl-tel-cutoff', t.telCutoff);
    setTxt('steam-lbl-tel-power', t.telPower);
    setTxt('steam-lbl-tel-torque', t.telTorque);

    setTxt('steam-dyno-section-title', t.dynoSection);
    setTxt('steam-pv-section-title', t.pvSection);
    setTxt('steam-legend-power', t.legendPower);
    setTxt('steam-legend-torque', t.legendTorque);
    setTxt('steam-lbl-stat-mep', t.statMep);
    setTxt('steam-lbl-stat-indicated', t.statIndicated);
    setTxt('steam-lbl-stat-eff', t.statEff);
    setTxt('steam-lbl-stat-flow', t.statSteamFlow);
    setTxt('steam-lbl-stat-fuel', t.statFuel);
    setTxt('steam-lbl-stat-piston', t.statPistonSpeed);

    if (btnSlowMoLbl) {
      btnSlowMoLbl.textContent = sim.slowMo > 1 ? `${t.btnSlowMo} ${sim.slowMo}×` : t.btnSlowMo;
    }

    setActivePage(currentPageIdx);
    populateSelectLabels();
    renderTypeCards();
    syncPowerUI();
    inspectHandle?.syncUI();
    updateSimulationAndRender();
  }

  btnBackLauncher?.addEventListener('click', () => {
    setSteamOn(false);
    onShowLauncher();
  });

  btnPagePrev?.addEventListener('click', () => setActivePage(currentPageIdx - 1));
  btnPageNext?.addEventListener('click', () => setActivePage(currentPageIdx + 1));
  pageDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = parseInt(dot.getAttribute('data-steam-page') || '0', 10);
      setActivePage(Number.isFinite(idx) ? idx : 0);
    });
  });

  const syncPressurePair = (val: string) => {
    const num = Math.max(0.5, Math.min(60, parseFloat(val) || 12));
    if (inputPressure) inputPressure.value = num.toFixed(1);
    if (rangePressure) rangePressure.value = num.toFixed(1);
    updateSimulationAndRender();
  };
  inputPressure?.addEventListener('change', () => syncPressurePair(inputPressure.value));
  rangePressure?.addEventListener('input', () => syncPressurePair(rangePressure.value));

  const syncCutoffPair = (val: string) => {
    const num = Math.max(12, Math.min(85, parseInt(val, 10) || 45));
    if (inputCutoff) inputCutoff.value = String(num);
    if (rangeCutoff) rangeCutoff.value = String(num);
    updateSimulationAndRender();
  };
  inputCutoff?.addEventListener('change', () => syncCutoffPair(inputCutoff.value));
  rangeCutoff?.addEventListener('input', () => syncCutoffPair(rangeCutoff.value));

  [
    selectBoiler,
    selectFuel,
    selectSuperheat,
    selectCondenser,
    selectCylinders,
    selectActing,
    inputBore,
    inputStroke,
    selectValveGear,
    selectFlywheel,
    selectGovernor,
    inputMaxRpm,
    selectReverser,
  ].forEach((el) => {
    el?.addEventListener('change', () => updateSimulationAndRender());
  });

  btnPower?.addEventListener('click', () => setSteamOn(!sim.on));

  rangeThrottle?.addEventListener('input', () => {
    sim.throttlePct = Math.max(0, Math.min(100, Number(rangeThrottle.value) || 0));
    if (throttlePctVal) throttlePctVal.textContent = `${Math.round(sim.throttlePct)}%`;
  });

  btnSlowMo?.addEventListener('click', () => {
    const order = [1, 2, 5, 10];
    const next = order[(order.indexOf(sim.slowMo) + 1) % order.length];
    sim.slowMo = next;
    const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
    btnSlowMo.classList.toggle('ativo', next > 1);
    if (btnSlowMoLbl) {
      btnSlowMoLbl.textContent = next > 1 ? `${t.btnSlowMo} ${next}×` : t.btnSlowMo;
    }
  });

  btnWhistle?.addEventListener('click', () => engineAudio.playSteamWhistle());

  btnUnitToggle?.addEventListener('click', () => {
    sim.unitMode = sim.unitMode === 'metric' ? 'imperial' : 'metric';
    btnUnitToggle.textContent = sim.unitMode === 'imperial' ? 'hp / lb-ft' : 'kW / Nm';
    btnUnitToggle.classList.toggle('ativo', sim.unitMode === 'imperial');
    updateSimulationAndRender();
  });

  btnCutaway?.addEventListener('click', () => {
    if (!viewer) return;
    viewer.cutaway = !viewer.cutaway;
    viewer._needsRender = true;
    btnCutaway.classList.toggle('ativo', viewer.cutaway);
    btnCutaway.setAttribute('aria-pressed', String(viewer.cutaway));
  });

  btnAutoRotate?.addEventListener('click', () => {
    if (!viewer) return;
    viewer.autoRotate = !viewer.autoRotate;
    btnAutoRotate.classList.toggle('ativo', viewer.autoRotate);
    btnAutoRotate.setAttribute('aria-pressed', String(viewer.autoRotate));
    viewer._needsRender = true;
  });

  btnResetView?.addEventListener('click', () => viewer?.resetView());

  document.addEventListener('keydown', (e) => {
    if (appState.activePowertrainMode !== 'steam') return;
    if (
      e.code === 'Space' &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName || '')
    ) {
      e.preventDefault();
      if (sim.on && !sim.spaceHeld) {
        sim.spaceHeld = true;
        sim.preSpaceThrottlePct = sim.throttlePct;
        sim.throttlePct = 100;
        syncPowerUI();
      }
    }
  });

  document.addEventListener('keyup', (e) => {
    if (appState.activePowertrainMode !== 'steam') return;
    if (e.code === 'Space' && sim.spaceHeld) {
      sim.spaceHeld = false;
      sim.throttlePct = sim.preSpaceThrottlePct;
      syncPowerUI();
    }
  });

  bindDynoCanvasHover(dynoCanvas, sim, { zeroStartsAtZero: true });
  dynoCanvas?.addEventListener('pointermove', () => updateTelemetryUI());
  dynoCanvas?.addEventListener('pointerleave', () => updateTelemetryUI());

  window.addEventListener('resize', () => {
    if (appState.activePowertrainMode === 'steam') {
      viewer?.resize();
      redrawCharts();
    }
  });

  return {
    activate(lang: AppLang) {
      ensureViewer();
      syncFormFromConfig();
      applyLang(lang);
      setActivePage(currentPageIdx);
      viewer?.resize();
      if (viewer) {
        viewer.lastTime = performance.now();
        if (viewer._loopPaused) viewer.loop(performance.now());
      }
      requestAnimationFrame(() => redrawCharts());
    },
    deactivate() {
      setSteamOn(false);
      document.body.classList.remove('dyno-panel-visible');
      inspectHandle?.clear();
    },
    setLang(lang: AppLang) {
      applyLang(lang);
    },
    refreshStudioBg() {
      viewer?.rebuildEnv();
    },
    refreshPerfMode() {
      if (viewer) {
        viewer.resize();
        viewer._needsRender = true;
      }
      redrawCharts();
    },
    getSnapshot(): EngineSnapshot {
      const t = STEAM_I18N[currentLang] || STEAM_I18N.pt;
      return {
        mode: 'ice',
        config: currentCfg as unknown as Record<string, unknown>,
        peak_power_kw: lastDyno.peakPowerKw,
        peak_torque_nm: lastDyno.peakTorqueNm,
        max_rpm: currentCfg.max_rpm,
        summary: `${t.types[currentCfg.engine_type].name} · ${currentCfg.boiler_pressure_bar.toFixed(1)} bar`,
      } as unknown as EngineSnapshot;
    },
    loadConfig(cfg: Record<string, unknown>) {
      currentCfg = clampSteamConfig(cfg as Partial<SteamConfig>);
      syncFormFromConfig();
      renderTypeCards();
      updateSimulationAndRender();
    },
    setPage(pageIdx: number) {
      setActivePage(pageIdx);
    },
  };
}
