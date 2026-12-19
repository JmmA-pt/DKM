import { engineAudio } from '../audio/engineAudio';
import { bindDynoCanvasHover, drawDynoChart, triggerDynoDrawIn } from '../charts/dynoChart';
import { JetMotor3DViewer } from '../graphics/jetViewer';
import { JET_I18N } from '../i18n/jet';
import {
  canJetEngineUseAfterburner,
  clampJetConfig,
  computeJetDyno,
  getDefaultJetConfig,
  getJetSpoolInertia,
  JET_ENGINE_TYPE_ORDER,
  JET_ENGINE_TYPE_SPECS,
} from '../physics/jetPhysics';
import { formatPowerStr, sampleDynoAtRpm } from '../physics/units';
import { appState } from '../state/appState';
import type {
  ActiveModeController,
  AppLang,
  EngineSnapshot,
  JetAfterburnerMode,
  JetBladeMaterial,
  JetCombustorType,
  JetConfig,
  JetCycleMode,
  JetDynoResult,
  JetEngineSim,
  JetEngineTypeId,
  JetFuelType,
  JetIntakeType,
  JetNozzleType,
  JetSpoolConfig,
  JetStationPoint,
} from '../types/powertrain';
import { bindExplodedAndHoverControls, type ExplodedInspectHandle } from './partInspect';
import { triggerEngineStartPulse } from './redlineVisual';
import { createTachometerGauge } from './tachometerGauge';
import { evaluateJetStartupStep } from '../physics/engineStartup';

export interface JetController extends ActiveModeController {
  activate(lang: AppLang): void;
  setPage(pageIdx: number): void;
}

function drawJetStationChart(
  canvas: HTMLCanvasElement | null,
  stations: JetStationPoint[]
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
  if (!ctx || !stations.length) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  const cw = rect.width;
  const ch = rect.height;
  ctx.clearRect(0, 0, cw, ch);

  const padL = 28;
  const padR = 26;
  const padT = 12;
  const padB = 20;
  const pw = Math.max(40, cw - padL - padR);
  const ph = Math.max(40, ch - padT - padB);

  const maxP = Math.max(8, ...stations.map((s) => s.pBar)) * 1.12;
  const maxT = Math.max(900, ...stations.map((s) => s.tC)) * 1.1;

  const xOf = (idx: number) => padL + (idx / Math.max(1, stations.length - 1)) * pw;
  const yP = (p: number) => padT + ph - (Math.max(0, p) / maxP) * ph;
  const yT = (t: number) => padT + ph - (Math.max(0, t) / maxT) * ph;

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const gy = padT + (ph * i) / 3;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + pw, gy);
    ctx.stroke();
  }

  ctx.font = '600 8px "JetBrains Mono", monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(maxP)}b`, padL - 3, padT + 7);
  ctx.fillStyle = '#f97316';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(maxT)}°`, padL + pw + 3, padT + 7);

  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  stations.forEach((st, idx) => {
    ctx.fillText(st.station, xOf(idx), ch - 4);
  });

  // Pressure curve (cyan)
  ctx.beginPath();
  stations.forEach((st, idx) => {
    const x = xOf(idx);
    const y = yP(st.pBar);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Temperature curve (orange)
  ctx.beginPath();
  stations.forEach((st, idx) => {
    const x = xOf(idx);
    const y = yT(st.tC);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

export function createJetController(onShowLauncher: () => void): JetController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

  const btnBackLauncher = byId<HTMLButtonElement>('jet-btn-back-launcher');
  const btnCutaway = byId<HTMLButtonElement>('jet-btn-3d-cutaway');
  const btnExploded = byId<HTMLButtonElement>('jet-btn-3d-exploded');
  const btnAutoRotate = byId<HTMLButtonElement>('jet-btn-3d-autorotate');
  const btnResetView = byId<HTMLButtonElement>('jet-btn-3d-reset');

  const dashboardMain = byId<HTMLElement>('jet-dashboard-main');
  const widgetDyno = byId<HTMLElement>('jet-widget-dyno');
  const typesListEl = byId<HTMLElement>('jet-types-list');

  const cfgPageTitle = byId<HTMLElement>('jet-cfg-page-title');
  const btnPagePrev = byId<HTMLButtonElement>('jet-btn-page-prev');
  const btnPageNext = byId<HTMLButtonElement>('jet-btn-page-next');
  const pageDots = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-jet-page]'));
  const pagePanes = Array.from(document.querySelectorAll<HTMLElement>('[data-jet-page-pane]'));

  const selectIntake = byId<HTMLSelectElement>('jet-select-intake');
  const inputBpr = byId<HTMLInputElement>('jet-input-bpr');
  const rangeBpr = byId<HTMLInputElement>('jet-range-bpr');
  const inputCompStages = byId<HTMLInputElement>('jet-input-comp-stages');
  const inputOpr = byId<HTMLInputElement>('jet-input-opr');
  const inputFanDiam = byId<HTMLInputElement>('jet-input-fan-diam');
  const selectBladeMat = byId<HTMLSelectElement>('jet-select-blade-mat');

  const selectCombustor = byId<HTMLSelectElement>('jet-select-combustor');
  const selectFuel = byId<HTMLSelectElement>('jet-select-fuel');
  const inputTit = byId<HTMLInputElement>('jet-input-tit');
  const rangeTit = byId<HTMLInputElement>('jet-range-tit');
  const inputTurbStages = byId<HTMLInputElement>('jet-input-turb-stages');
  const selectSpools = byId<HTMLSelectElement>('jet-select-spools');
  const inputFuelFlow = byId<HTMLInputElement>('jet-input-fuel-flow');

  const selectAfterburner = byId<HTMLSelectElement>('jet-select-afterburner');
  const selectNozzle = byId<HTMLSelectElement>('jet-select-nozzle');
  const selectCycle = byId<HTMLSelectElement>('jet-select-cycle');
  const inputMaxRpm = byId<HTMLInputElement>('jet-input-max-rpm');
  const selectReverser = byId<HTMLSelectElement>('jet-select-reverser');
  const cfgWarning = byId<HTMLElement>('jet-cfg-warning');

  const btnPower = byId<HTMLButtonElement>('jet-btn-power');
  const btnPowerLbl = byId<HTMLElement>('jet-btn-power-label');
  const throttleWrap = byId<HTMLElement>('jet-throttle-wrap');
  const rangeThrottle = byId<HTMLInputElement>('jet-range-throttle');
  const throttlePctVal = byId<HTMLElement>('jet-throttle-pct-value');
  const btnSlowMo = byId<HTMLButtonElement>('jet-btn-slow-mo');
  const btnSlowMoLbl = byId<HTMLElement>('jet-btn-slow-mo-label');
  const btnAfterburner = byId<HTMLButtonElement>('jet-btn-afterburner');

  const telemetryRpmPill = byId<HTMLElement>('jet-telemetry-rpm-pill');
  const liveRpmVal = byId<HTMLElement>('jet-live-rpm-value');
  const liveEgtVal = byId<HTMLElement>('jet-live-egt-value');
  const liveThrustVal = byId<HTMLElement>('jet-live-thrust-value');
  const liveOprVal = byId<HTMLElement>('jet-live-opr-value');
  const liveTsfcVal = byId<HTMLElement>('jet-live-tsfc-value');

  const dynoCanvas = byId<HTMLCanvasElement>('jet-dyno-canvas');
  const stationCanvas = byId<HTMLCanvasElement>('jet-station-canvas');
  const dynoPeakBadge = byId<HTMLElement>('jet-dyno-peak-badge');
  const dynoLiveReadout = byId<HTMLElement>('jet-dyno-live-readout');
  const btnUnitToggle = byId<HTMLButtonElement>('jet-btn-unit-toggle');
  const tachGauge = createTachometerGauge(telemetryRpmPill);

  const statDryThrust = byId<HTMLElement>('jet-stat-dry');
  const statWetThrust = byId<HTMLElement>('jet-stat-wet');
  const statTsfc = byId<HTMLElement>('jet-stat-tsfc');
  const statEgt = byId<HTMLElement>('jet-stat-egt');
  const statJetVel = byId<HTMLElement>('jet-stat-vel');
  const statTwr = byId<HTMLElement>('jet-stat-twr');

  let currentLang: AppLang = appState.appLang || 'pt';
  let currentCfg: JetConfig = getDefaultJetConfig('turbofan_low');
  let lastDyno: JetDynoResult = computeJetDyno(currentCfg);
  let viewer: JetMotor3DViewer | null = null;
  let inspectHandle: ExplodedInspectHandle | null = null;
  let currentPageIdx = 0;
  let jetStartAt = 0;

  const sim: JetEngineSim = {
    on: false,
    throttlePct: 0,
    spaceHeld: false,
    preSpaceThrottlePct: 0,
    afterburnerActive: currentCfg.afterburner !== 'Desligado',
    currentRpm: 0,
    idleRpm: 3000,
    maxRpm: currentCfg.max_rpm,
    liveEgtC: 22,
    liveThrustKn: 0,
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
    const t = JET_I18N[currentLang] || JET_I18N.pt;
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
    if (appState.activePowertrainMode === 'jet') {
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
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    typesListEl.innerHTML = '';

    for (const typeId of JET_ENGINE_TYPE_ORDER) {
      const entry = t.types[typeId];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'jet-type-card';
      if (currentCfg.engine_type === typeId) {
        card.classList.add('is-selected');
      }

      const head = document.createElement('div');
      head.className = 'jet-type-card-head';

      const nameEl = document.createElement('span');
      nameEl.className = 'jet-type-name';
      nameEl.textContent = entry.name;

      const badgeEl = document.createElement('span');
      badgeEl.className = 'jet-type-badge';
      badgeEl.textContent = entry.badge;

      head.append(nameEl, badgeEl);

      const descEl = document.createElement('div');
      descEl.className = 'jet-type-desc';
      descEl.textContent = entry.desc;

      const specsEl = document.createElement('div');
      specsEl.className = 'jet-type-specs';
      specsEl.textContent = `${entry.era} · ${entry.specs}`;

      card.append(head, descEl, specsEl);
      card.addEventListener('click', () => {
        selectEngineType(typeId);
      });
      typesListEl.appendChild(card);
    }
  }

  function syncFormFromConfig() {
    if (selectIntake) selectIntake.value = currentCfg.intake_type;
    if (inputBpr) inputBpr.value = currentCfg.bpr.toFixed(1);
    if (rangeBpr) rangeBpr.value = currentCfg.bpr.toFixed(1);
    if (inputCompStages) inputCompStages.value = String(currentCfg.compressor_stages);
    if (inputOpr) inputOpr.value = currentCfg.opr.toFixed(1);
    if (inputFanDiam) inputFanDiam.value = String(currentCfg.fan_diam_mm);
    if (selectBladeMat) selectBladeMat.value = currentCfg.blade_material;

    if (selectCombustor) selectCombustor.value = currentCfg.combustor_type;
    if (selectFuel) selectFuel.value = currentCfg.fuel_type;
    if (inputTit) inputTit.value = String(currentCfg.tit_c);
    if (rangeTit) rangeTit.value = String(currentCfg.tit_c);
    if (inputTurbStages) inputTurbStages.value = String(currentCfg.turbine_stages);
    if (selectSpools) selectSpools.value = currentCfg.spools;
    if (inputFuelFlow) inputFuelFlow.value = String(currentCfg.fuel_flow_pct);

    const abSupported = canJetEngineUseAfterburner(currentCfg);
    if (!abSupported) {
      currentCfg.afterburner = 'Desligado';
    }
    if (selectAfterburner) {
      selectAfterburner.value = abSupported ? currentCfg.afterburner : 'Desligado';
      selectAfterburner.disabled = !abSupported;
    }
    if (selectNozzle) selectNozzle.value = currentCfg.nozzle_type;
    if (selectCycle) selectCycle.value = currentCfg.cycle_mode;
    if (inputMaxRpm) inputMaxRpm.value = String(currentCfg.max_rpm);
    if (selectReverser) selectReverser.value = currentCfg.reverser;

    const abOn = abSupported && currentCfg.afterburner !== 'Desligado';
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    sim.afterburnerActive = abOn;
    if (btnAfterburner) {
      btnAfterburner.disabled = !abSupported;
      btnAfterburner.title = abSupported ? '' : t.abDisabledTitle;
      btnAfterburner.classList.toggle('ativo', abOn);
      btnAfterburner.setAttribute('aria-pressed', String(abOn));
    }
    if (selectAfterburner) {
      selectAfterburner.title = abSupported ? '' : t.abDisabledTitle;
    }
  }

  function selectEngineType(typeId: JetEngineTypeId) {
    currentCfg = getDefaultJetConfig(typeId);
    syncFormFromConfig();
    renderTypeCards();
    updateSimulationAndRender();
  }

  function readConfigFromForm(): JetConfig {
    return clampJetConfig({
      engine_type: currentCfg.engine_type,
      cycle_mode: (selectCycle?.value as JetCycleMode) || currentCfg.cycle_mode,
      intake_type: (selectIntake?.value as JetIntakeType) || currentCfg.intake_type,
      bpr: parseFloat(inputBpr?.value ?? String(currentCfg.bpr)),
      compressor_stages: parseInt(inputCompStages?.value ?? String(currentCfg.compressor_stages), 10),
      opr: parseFloat(inputOpr?.value || String(currentCfg.opr)),
      fan_diam_mm: parseFloat(inputFanDiam?.value || String(currentCfg.fan_diam_mm)),
      blade_material: (selectBladeMat?.value as JetBladeMaterial) || currentCfg.blade_material,
      combustor_type: (selectCombustor?.value as JetCombustorType) || currentCfg.combustor_type,
      fuel_type: (selectFuel?.value as JetFuelType) || currentCfg.fuel_type,
      tit_c: parseFloat(inputTit?.value || String(currentCfg.tit_c)),
      turbine_stages: parseInt(inputTurbStages?.value ?? String(currentCfg.turbine_stages), 10),
      spools: (selectSpools?.value as JetSpoolConfig) || currentCfg.spools,
      fuel_flow_pct: parseFloat(inputFuelFlow?.value || String(currentCfg.fuel_flow_pct)),
      afterburner: (selectAfterburner?.value as JetAfterburnerMode) || currentCfg.afterburner,
      nozzle_type: (selectNozzle?.value as JetNozzleType) || currentCfg.nozzle_type,
      max_rpm: parseInt(inputMaxRpm?.value || String(currentCfg.max_rpm), 10),
      reverser: (selectReverser?.value as 'closed' | 'deployed') || 'closed',
    });
  }

  function redrawCharts() {
    if (currentPageIdx !== 3) return;
    drawDynoChart(dynoCanvas, sim, { zeroStartsAtZero: true });
    drawJetStationChart(stationCanvas, lastDyno.stations);
  }

  function formatThrust(kn: number): string {
    if (sim.unitMode === 'imperial') {
      return `${Math.round(kn * 224.809).toLocaleString()} lbf`;
    }
    return `${kn.toFixed(1)} kN`;
  }

  function updateTelemetryUI() {
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    const sample = sim.on
      ? sampleDynoAtRpm(sim.dynoPoints, sim.currentRpm, true)
      : { powerKw: 0, torqueNm: 0 };

    const setIfChanged = (el: HTMLElement | null, val: string) => {
      if (el && el.textContent !== val) el.textContent = val;
    };
    setIfChanged(liveRpmVal, `${Math.round(sim.currentRpm)} RPM`);
    setIfChanged(liveEgtVal, `${Math.round(sim.liveEgtC)} °C`);
    setIfChanged(liveThrustVal, formatThrust(sim.liveThrustKn));
    setIfChanged(liveOprVal, `${currentCfg.opr.toFixed(1)}:1`);
    setIfChanged(liveTsfcVal, `${lastDyno.tsfcGkns.toFixed(1)} g/kN·s`);
    tachGauge.update(sim.currentRpm, sim.maxRpm, sim.on);

    if (dynoLiveReadout) {
      let nextReadout = t.jetOffReadout;
      if (sim.hoverRpm !== null) {
        const hs = sampleDynoAtRpm(sim.dynoPoints, sim.hoverRpm, true);
        nextReadout = `${Math.round(sim.hoverRpm)} RPM · ${formatPowerStr(hs.powerKw, sim.unitMode)}`;
      } else if (sim.on) {
        nextReadout = `${Math.round(sim.currentRpm)} RPM · ${formatPowerStr(sample.powerKw, sim.unitMode)}`;
      }
      if (dynoLiveReadout.textContent !== nextReadout) dynoLiveReadout.textContent = nextReadout;
    }
  }

  function updateSimulationAndRender() {
    const rawCfg = readConfigFromForm();
    const abSupported = canJetEngineUseAfterburner(rawCfg);
    if (!abSupported) {
      rawCfg.afterburner = 'Desligado';
    }
    currentCfg = rawCfg;
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    if (selectAfterburner) {
      if (!abSupported) selectAfterburner.value = 'Desligado';
      selectAfterburner.disabled = !abSupported;
      selectAfterburner.title = abSupported ? '' : t.abDisabledTitle;
    }
    if (inputCompStages && document.activeElement !== inputCompStages) {
      inputCompStages.value = String(currentCfg.compressor_stages);
    }
    if (inputOpr && document.activeElement !== inputOpr) {
      inputOpr.value = currentCfg.opr.toFixed(1);
    }
    if (inputFanDiam && document.activeElement !== inputFanDiam) {
      inputFanDiam.value = String(currentCfg.fan_diam_mm);
    }
    if (inputTurbStages && document.activeElement !== inputTurbStages) {
      inputTurbStages.value = String(currentCfg.turbine_stages);
    }
    if (inputFuelFlow && document.activeElement !== inputFuelFlow) {
      inputFuelFlow.value = String(currentCfg.fuel_flow_pct);
    }
    if (inputMaxRpm && document.activeElement !== inputMaxRpm) {
      inputMaxRpm.value = String(currentCfg.max_rpm);
    }
    lastDyno = computeJetDyno(currentCfg);

    const spec = JET_ENGINE_TYPE_SPECS[currentCfg.engine_type];
    sim.maxRpm = currentCfg.max_rpm;
    sim.idleRpm = Math.round(spec.minRpm);
    sim.afterburnerActive = abSupported && currentCfg.afterburner !== 'Desligado';
    sim.dynoPoints = lastDyno.dynoPoints;
    sim.peakPowerKw = lastDyno.peakPowerKw;
    sim.peakPowerRpm = lastDyno.peakPowerRpm;
    sim.peakTorqueNm = lastDyno.peakTorqueNm;
    sim.peakTorqueRpm = lastDyno.peakTorqueRpm;

    if (btnAfterburner) {
      btnAfterburner.disabled = !abSupported;
      btnAfterburner.title = abSupported ? '' : t.abDisabledTitle;
      btnAfterburner.classList.toggle('ativo', sim.afterburnerActive);
      btnAfterburner.setAttribute('aria-pressed', String(sim.afterburnerActive));
    }

    if (dynoPeakBadge) {
      dynoPeakBadge.textContent = `${formatThrust(lastDyno.wetThrustKn)} · ${formatPowerStr(
        lastDyno.peakPowerKw,
        sim.unitMode
      )}`;
    }
    if (statDryThrust) statDryThrust.textContent = formatThrust(lastDyno.dryThrustKn);
    if (statWetThrust) statWetThrust.textContent = formatThrust(lastDyno.wetThrustKn);
    if (statTsfc) statTsfc.textContent = `${lastDyno.tsfcGkns.toFixed(1)} g/kN·s`;
    if (statEgt) statEgt.textContent = `${lastDyno.egtC} °C`;
    if (statJetVel) statJetVel.textContent = `${lastDyno.exhaustVelMs} m/s (M${lastDyno.exhaustMach.toFixed(2)})`;
    if (statTwr) statTwr.textContent = `${lastDyno.thrustToWeight.toFixed(2)}:1`;

    if (cfgWarning) {
      if (lastDyno.warningKeys.length > 0) {
        cfgWarning.textContent = lastDyno.warningKeys.map((k) => t.warnings[k] || k).join(' · ');
        cfgWarning.hidden = false;
      } else {
        cfgWarning.hidden = true;
      }
    }
    const titOver = lastDyno.warningKeys.includes('warn_blade_overtemp');
    if (inputTit) inputTit.classList.toggle('input-alerta', titOver);

    viewer?.setConfig(currentCfg);
    updateTelemetryUI();
    redrawCharts();
  }

  function syncPowerUI() {
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    if (btnPower) {
      btnPower.classList.toggle('ligado', sim.on);
      btnPower.setAttribute('aria-pressed', String(sim.on));
    }
    if (btnPowerLbl) {
      btnPowerLbl.textContent = sim.on ? t.btnStopJet : t.btnStartJet;
    }
    if (throttleWrap) throttleWrap.classList.toggle('disabled', !sim.on);
    if (rangeThrottle) {
      rangeThrottle.disabled = !sim.on;
      rangeThrottle.value = String(Math.round(sim.throttlePct));
    }
    if (throttlePctVal) throttlePctVal.textContent = `${Math.round(sim.throttlePct)}%`;
  }

  function setJetOn(on: boolean) {
    sim.on = on;
    if (on) {
      engineAudio.unlock();
      triggerEngineStartPulse(btnPower, throttleWrap);
      jetStartAt = sim.currentRpm < sim.idleRpm * 0.3 ? performance.now() : 0;
    } else {
      jetStartAt = 0;
      sim.throttlePct = 0;
      sim.spaceHeld = false;
      engineAudio.silence();
    }
    syncPowerUI();
  }

  function stepJetSim(dt: number) {
    if (appState.activePowertrainMode !== 'jet') return;
    const inertia = getJetSpoolInertia(currentCfg.spools);
    const spoolsCount = currentCfg.spools === '1 Eixo' ? 1 : currentCfg.spools === '3 Eixos' ? 3 : 2;
    const idleU = Math.max(0, Math.min(1, sim.idleRpm / Math.max(1000, sim.maxRpm)));
    const idleEgtBase = 320 + (lastDyno.egtC - 320) * Math.pow(idleU, 1.15);

    if (!sim.on || sim.throttlePct > 1) {
      jetStartAt = 0;
    }

    let targetRpm = sim.on
      ? sim.idleRpm + ((sim.maxRpm - sim.idleRpm) * Math.max(0, Math.min(100, sim.throttlePct))) / 100
      : 0;
    let rate = sim.on ? (sim.throttlePct > 10 ? 1.8 : 0.9) / inertia : 0.65 / inertia;

    const u = Math.max(0, Math.min(1, sim.currentRpm / Math.max(1000, sim.maxRpm)));
    const abLit =
      sim.on &&
      sim.afterburnerActive &&
      sim.throttlePct > 65 &&
      canJetEngineUseAfterburner(currentCfg);
    const targetThrust = sim.on ? (abLit ? lastDyno.wetThrustKn : lastDyno.dryThrustKn) * (0.04 + 0.96 * Math.pow(u, 1.85)) : 0;
    let targetEgt = sim.on ? 320 + (lastDyno.egtC - 320) * Math.pow(u, 1.15) : 22;

    if (sim.on && jetStartAt > 0) {
      const jStep = evaluateJetStartupStep(Math.max(0, performance.now() - jetStartAt), {
        idleRpm: sim.idleRpm,
        maxRpm: sim.maxRpm,
        idleEgtC: idleEgtBase,
        spools: spoolsCount,
      });
      if (jStep.active) {
        targetRpm = jStep.targetRpm;
        targetEgt = jStep.targetEgtC;
        rate *= jStep.climbRateMult;
      } else {
        jetStartAt = 0;
      }
    }

    sim.currentRpm += (targetRpm - sim.currentRpm) * Math.min(1, dt * rate);
    if (!sim.on && sim.currentRpm < 15) sim.currentRpm = 0;

    sim.liveThrustKn += (targetThrust - sim.liveThrustKn) * Math.min(1, dt * 3.0);
    sim.liveEgtC += (targetEgt - sim.liveEgtC) * Math.min(1, dt * 2.8);

    engineAudio.updateJet(currentCfg, sim);
    updateTelemetryUI();
  }

  function ensureViewer() {
    if (viewer) return;
    const canvas = byId<HTMLCanvasElement>('jet-3d-canvas');
    if (!canvas) return;
    viewer = new JetMotor3DViewer(canvas, {
      isActiveMode: () => appState.activePowertrainMode === 'jet',
      isOn: () => sim.on,
      isAfterburnerActive: () =>
        canJetEngineUseAfterburner(currentCfg) && sim.afterburnerActive && sim.throttlePct > 65,
      getCurrentRpm: () => sim.currentRpm,
      getMaxRpm: () => sim.maxRpm,
      getThrottlePct: () => sim.throttlePct,
      getSlowMo: () => sim.slowMo,
      onTick: (dt) => stepJetSim(dt),
    });
    viewer.setConfig(currentCfg);

    inspectHandle = bindExplodedAndHoverControls({
      viewer,
      btnExploded,
      shellRootId: 'app-jet',
      alwaysAllowExploded: true,
      getLang: () => currentLang,
      getLabels: () => {
        const t = JET_I18N[currentLang] || JET_I18N.pt;
        return { on: t.explodedOn, off: t.explodedOff, title: t.explodedTitle };
      },
    });
  }

  function populateSelectLabels() {
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    const updateOpts = (sel: HTMLSelectElement | null, map: Record<string, string>) => {
      if (!sel) return;
      Array.from(sel.options).forEach((opt) => {
        if (map[opt.value]) opt.textContent = map[opt.value];
      });
    };
    updateOpts(selectIntake, t.optIntake);
    updateOpts(selectBladeMat, t.optBladeMat);
    updateOpts(selectCombustor, t.optCombustor);
    updateOpts(selectFuel, t.optFuel);
    updateOpts(selectSpools, t.optSpools);
    updateOpts(selectAfterburner, t.optAfterburner);
    updateOpts(selectNozzle, t.optNozzle);
    updateOpts(selectCycle, t.optCycle);
    if (selectReverser) {
      const cOpt = selectReverser.querySelector<HTMLOptionElement>('option[value="closed"]');
      const dOpt = selectReverser.querySelector<HTMLOptionElement>('option[value="deployed"]');
      if (cOpt) cOpt.textContent = t.reverserClosed;
      if (dOpt) dOpt.textContent = t.reverserDeployed;
    }
  }

  function applyLang(lang: AppLang) {
    currentLang = lang === 'en' ? 'en' : 'pt';
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    const setTxt = (id: string, val: string) => {
      const el = byId<HTMLElement>(id);
      if (el) el.textContent = val;
    };

    setTxt('jet-mode-pill', t.modePill);
    setTxt('jet-btn-back-launcher', t.backLauncher);
    if (btnPagePrev) btnPagePrev.title = t.prevPageTitle;
    if (btnPageNext) btnPageNext.title = t.nextPageTitle;
    setTxt('jet-btn-3d-cutaway', t.cutaway);
    setTxt('jet-btn-3d-autorotate', t.autoRotate);
    setTxt('jet-btn-3d-reset', t.resetView);
    setTxt('jet-settings-lbl', t.settings);
    setTxt('jet-win-dyno-title', t.winDynoTitle);

    setTxt('jet-lbl-intake', t.lblIntakeType);
    setTxt('jet-lbl-bpr', t.lblBpr);
    setTxt('jet-lbl-comp-stages', t.lblCompStages);
    setTxt('jet-lbl-opr', t.lblOpr);
    setTxt('jet-lbl-fan-diam', t.lblFanDiam);
    setTxt('jet-lbl-blade-mat', t.lblBladeMat);
    setTxt('jet-lbl-combustor', t.lblCombustor);
    setTxt('jet-lbl-fuel', t.lblFuelType);
    setTxt('jet-lbl-tit', t.lblTit);
    setTxt('jet-lbl-turb-stages', t.lblTurbStages);
    setTxt('jet-lbl-spools', t.lblSpools);
    setTxt('jet-lbl-fuel-flow', t.lblFuelFlow);
    setTxt('jet-lbl-afterburner', t.lblAfterburner);
    setTxt('jet-lbl-nozzle', t.lblNozzleType);
    setTxt('jet-lbl-cycle', t.lblCycleMode);
    setTxt('jet-lbl-max-rpm', t.lblMaxRpm);
    setTxt('jet-lbl-reverser', t.lblReverser);

    setTxt('jet-lbl-throttle', t.lblThrottle);
    setTxt('jet-btn-afterburner-lbl', t.btnAfterburner);
    setTxt('jet-lbl-tel-rpm', t.telRpm);
    setTxt('jet-lbl-tel-egt', t.telEgt);
    setTxt('jet-lbl-tel-thrust', t.telThrust);
    setTxt('jet-lbl-tel-opr', t.telOpr);
    setTxt('jet-lbl-tel-tsfc', t.telTsfc);

    setTxt('jet-dyno-section-title', t.dynoSection);
    setTxt('jet-station-section-title', t.stationSection);
    setTxt('jet-legend-power', t.legendPower);
    setTxt('jet-legend-torque', t.legendTorque);
    setTxt('jet-lbl-stat-dry', t.statDryThrust);
    setTxt('jet-lbl-stat-wet', t.statWetThrust);
    setTxt('jet-lbl-stat-tsfc', t.statTsfc);
    setTxt('jet-lbl-stat-egt', t.statEgt);
    setTxt('jet-lbl-stat-vel', t.statJetVel);
    setTxt('jet-lbl-stat-twr', t.statTwr);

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
    setJetOn(false);
    onShowLauncher();
  });

  btnPagePrev?.addEventListener('click', () => setActivePage(currentPageIdx - 1));
  btnPageNext?.addEventListener('click', () => setActivePage(currentPageIdx + 1));
  pageDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = parseInt(dot.getAttribute('data-jet-page') || '0', 10);
      setActivePage(Number.isFinite(idx) ? idx : 0);
    });
  });

  const syncBprPair = (val: string) => {
    const num = Math.max(0, Math.min(12, parseFloat(val) || 0));
    if (inputBpr) inputBpr.value = num.toFixed(1);
    if (rangeBpr) rangeBpr.value = num.toFixed(1);
    updateSimulationAndRender();
  };
  inputBpr?.addEventListener('change', () => syncBprPair(inputBpr.value));
  rangeBpr?.addEventListener('input', () => syncBprPair(rangeBpr.value));

  const syncTitPair = (val: string) => {
    const num = Math.max(750, Math.min(1800, parseInt(val, 10) || 1200));
    if (inputTit) inputTit.value = String(num);
    if (rangeTit) rangeTit.value = String(num);
    updateSimulationAndRender();
  };
  inputTit?.addEventListener('change', () => syncTitPair(inputTit.value));
  rangeTit?.addEventListener('input', () => syncTitPair(rangeTit.value));

  [
    selectIntake,
    inputCompStages,
    inputOpr,
    inputFanDiam,
    selectBladeMat,
    selectCombustor,
    selectFuel,
    inputTurbStages,
    selectSpools,
    inputFuelFlow,
    selectAfterburner,
    selectNozzle,
    selectCycle,
    inputMaxRpm,
    selectReverser,
  ].forEach((el) => {
    el?.addEventListener('change', () => updateSimulationAndRender());
  });

  btnPower?.addEventListener('click', () => setJetOn(!sim.on));

  rangeThrottle?.addEventListener('input', () => {
    sim.throttlePct = Math.max(0, Math.min(100, Number(rangeThrottle.value) || 0));
    if (throttlePctVal) throttlePctVal.textContent = `${Math.round(sim.throttlePct)}%`;
  });

  btnAfterburner?.addEventListener('click', () => {
    if (!canJetEngineUseAfterburner(currentCfg)) return;
    const nextMode: JetAfterburnerMode =
      currentCfg.afterburner === 'Desligado' ? 'Pós-Combustor Máx.' : 'Desligado';
    if (selectAfterburner) selectAfterburner.value = nextMode;
    updateSimulationAndRender();
  });

  btnSlowMo?.addEventListener('click', () => {
    const order = [1, 2, 5, 10];
    const next = order[(order.indexOf(sim.slowMo) + 1) % order.length];
    sim.slowMo = next;
    const t = JET_I18N[currentLang] || JET_I18N.pt;
    btnSlowMo.classList.toggle('ativo', next > 1);
    if (btnSlowMoLbl) {
      btnSlowMoLbl.textContent = next > 1 ? `${t.btnSlowMo} ${next}×` : t.btnSlowMo;
    }
  });

  btnUnitToggle?.addEventListener('click', () => {
    sim.unitMode = sim.unitMode === 'metric' ? 'imperial' : 'metric';
    btnUnitToggle.textContent = sim.unitMode === 'imperial' ? 'lbf / hp' : 'kN / kW';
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
    if (appState.activePowertrainMode !== 'jet') return;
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
    if (appState.activePowertrainMode !== 'jet') return;
    if (e.code === 'Space' && sim.spaceHeld) {
      sim.spaceHeld = false;
      sim.throttlePct = sim.preSpaceThrottlePct;
      syncPowerUI();
    }
  });

  bindDynoCanvasHover(dynoCanvas, sim, { zeroStartsAtZero: true });
  dynoCanvas?.addEventListener('pointermove', () => updateTelemetryUI());
  dynoCanvas?.addEventListener('pointerleave', () => updateTelemetryUI());

  syncFormFromConfig();

  window.addEventListener('resize', () => {
    if (appState.activePowertrainMode === 'jet') {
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
      setJetOn(false);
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
      const t = JET_I18N[currentLang] || JET_I18N.pt;
      return {
        mode: 'ice',
        config: currentCfg as unknown as Record<string, unknown>,
        peak_power_kw: lastDyno.peakPowerKw,
        peak_torque_nm: lastDyno.peakTorqueNm,
        max_rpm: currentCfg.max_rpm,
        summary: `${t.types[currentCfg.engine_type].name} · ${lastDyno.wetThrustKn.toFixed(1)} kN`,
      } as unknown as EngineSnapshot;
    },
    loadConfig(cfg: Record<string, unknown>) {
      currentCfg = clampJetConfig(cfg as Partial<JetConfig>);
      syncFormFromConfig();
      renderTypeCards();
      updateSimulationAndRender();
    },
    setPage(pageIdx: number) {
      setActivePage(pageIdx);
    },
  };
}
