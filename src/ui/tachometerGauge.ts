import { appState } from '../state/appState';
import type { TachometerMode } from '../types/powertrain';

const SVG_NS = 'http://www.w3.org/2000/svg';
const START_DEG = -135;
const SWEEP_DEG = 270;

function polarXY(cx: number, cy: number, r: number, degFromTop: number): [number, number] {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return [cx + Math.cos(rad) * r, cy + Math.sin(rad) * r];
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [x1, y1] = polarXY(cx, cy, r, startDeg);
  const [x2, y2] = polarXY(cx, cy, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function chooseScaleMax(rawMaxRpm: number): {
  scaleMax: number;
  majorStep: number;
  minorPerMajor: number;
  div1000: boolean;
} {
  const maxR = Math.max(60, rawMaxRpm);
  if (maxR <= 1200) {
    const step = maxR <= 200 ? 50 : maxR <= 500 ? 100 : 200;
    const scaleMax = Math.max(step * 4, Math.ceil(maxR / step) * step);
    return { scaleMax, majorStep: step, minorPerMajor: 2, div1000: false };
  }
  const kMax = maxR / 1000;
  // Keep 5-10 crisp major marks across all RPM ranges including 18k-22k F1 engines and 50k+ turbines
  const stepK =
    kMax <= 4
      ? 0.5
      : kMax <= 10
        ? 1
        : kMax <= 20
          ? 2
          : kMax <= 36
            ? 4
            : kMax <= 60
              ? 5
              : kMax <= 100
                ? 10
                : 20;
  const scaleK = Math.max(stepK * 4, Math.ceil(kMax / stepK) * stepK);
  return { scaleMax: scaleK * 1000, majorStep: stepK * 1000, minorPerMajor: 2, div1000: true };
}

export interface TachometerGaugeHandle {
  update(rpm: number, maxRpm: number, isOn: boolean): void;
  syncMode(mode?: TachometerMode): void;
  destroy(): void;
}

export function createTachometerGauge(
  pillEl: HTMLElement | null,
  { analogOnly = false }: { analogOnly?: boolean } = {}
): TachometerGaugeHandle {
  if (!pillEl) {
    return { update() {}, syncMode() {}, destroy() {} };
  }

  const wrap = document.createElement('div');
  wrap.className = 'tach-dial-wrap';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.hidden = true;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'tach-dial-svg');

  const face = document.createElementNS(SVG_NS, 'circle');
  face.setAttribute('cx', '50');
  face.setAttribute('cy', '50');
  face.setAttribute('r', '47');
  face.setAttribute('class', 'tach-dial-face');

  const trackArc = document.createElementNS(SVG_NS, 'path');
  trackArc.setAttribute('d', arcPath(50, 50, 40, START_DEG, START_DEG + SWEEP_DEG));
  trackArc.setAttribute('class', 'tach-track-arc');

  const redArc = document.createElementNS(SVG_NS, 'path');
  redArc.setAttribute('class', 'tach-redline-arc');

  const ticksGroup = document.createElementNS(SVG_NS, 'g');
  ticksGroup.setAttribute('class', 'tach-ticks-group');

  const unitText = document.createElementNS(SVG_NS, 'text');
  unitText.setAttribute('x', '50');
  unitText.setAttribute('y', '36');
  unitText.setAttribute('text-anchor', 'middle');
  unitText.setAttribute('class', 'tach-unit-label');
  unitText.textContent = '×1000';

  svg.append(face, trackArc, redArc, ticksGroup, unitText);

  // Hardware-composited HTML needle overlay (instant rotation, zero SVG filter re-rasterization or CSS transition lag)
  const needleLayer = document.createElement('div');
  needleLayer.className = 'tach-needle-layer';
  const needleBlade = document.createElement('div');
  needleBlade.className = 'tach-needle-pointer';
  needleLayer.appendChild(needleBlade);

  const hubCap = document.createElement('div');
  hubCap.className = 'tach-hub-dot';

  const mixReadout = document.createElement('div');
  mixReadout.className = 'tach-mix-readout';
  const mixNum = document.createElement('span');
  mixNum.className = 'tach-mix-num';
  mixNum.textContent = '0';
  const mixUnit = document.createElement('small');
  mixUnit.className = 'tach-mix-unit';
  mixUnit.textContent = 'RPM';
  mixReadout.append(mixNum, mixUnit);

  wrap.append(svg, needleLayer, hubCap, mixReadout);
  pillEl.appendChild(wrap);

  const homeParent = pillEl.parentElement;
  const homeNext = pillEl.nextElementSibling;
  // analogOnly: the pill lives in the engine panel, so the dock is never touched.
  const dockEl = analogOnly ? null : (pillEl.closest('.engine-action-dock') as HTMLElement | null);
  const hasDockMain = Boolean(dockEl?.querySelector('.engine-dock-main'));

  const effectiveMode = (mode: TachometerMode): TachometerMode =>
    analogOnly && mode === 'digital' ? 'mix' : mode;

  function restoreHomeSlot() {
    if (analogOnly) return;
    dockEl?.classList.remove('has-analog-dock');
    if (homeParent && pillEl!.parentElement !== homeParent) {
      if (homeNext && homeNext.parentElement === homeParent) {
        homeParent.insertBefore(pillEl!, homeNext);
      } else {
        homeParent.prepend(pillEl!);
      }
    }
  }

  let builtScaleKey = '';
  let currentScaleMax = 8000;
  let lastRpm = 0;
  let lastMaxRpm = 8000;
  let lastOn = false;
  let lastRenderedDeg = Number.NaN;
  let lastRedZone: boolean | null = null;
  let lastMixTxt = '';

  function rebuildScale(maxRpm: number) {
    const key = `${Math.round(maxRpm)}`;
    if (key === builtScaleKey) return;
    builtScaleKey = key;

    const { scaleMax, majorStep, minorPerMajor, div1000 } = chooseScaleMax(maxRpm);
    currentScaleMax = scaleMax;
    unitText.textContent = div1000 ? '×1000' : 'RPM';

    const redFrac = Math.max(0.75, Math.min(0.95, (maxRpm * 0.86) / scaleMax));
    const redStart = START_DEG + redFrac * SWEEP_DEG;
    redArc.setAttribute('d', arcPath(50, 50, 40, redStart, START_DEG + SWEEP_DEG));

    ticksGroup.innerHTML = '';
    const totalMajors = Math.round(scaleMax / majorStep);
    const totalSteps = totalMajors * minorPerMajor;

    for (let i = 0; i <= totalSteps; i++) {
      const frac = i / totalSteps;
      const deg = START_DEG + frac * SWEEP_DEG;
      const isMajor = i % minorPerMajor === 0;
      const rOuter = 43.2;
      const rInner = isMajor ? 36.2 : 39.2;
      const [x1, y1] = polarXY(50, 50, rOuter, deg);
      const [x2, y2] = polarXY(50, 50, rInner, deg);

      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', x1.toFixed(2));
      line.setAttribute('y1', y1.toFixed(2));
      line.setAttribute('x2', x2.toFixed(2));
      line.setAttribute('y2', y2.toFixed(2));
      line.setAttribute('class', isMajor ? 'tach-tick-major' : 'tach-tick-minor');
      if (frac >= redFrac) line.classList.add('is-redline');
      ticksGroup.appendChild(line);

      if (isMajor) {
        const val = (i / minorPerMajor) * majorStep;
        const [lx, ly] = polarXY(50, 50, 29.8, deg);
        const lbl = document.createElementNS(SVG_NS, 'text');
        lbl.setAttribute('x', lx.toFixed(2));
        lbl.setAttribute('y', (ly + 2.4).toFixed(2));
        lbl.setAttribute('text-anchor', 'middle');
        lbl.setAttribute('class', frac >= redFrac ? 'tach-num is-redline' : 'tach-num');
        if (div1000) {
          const kv = val / 1000;
          lbl.textContent = Number.isInteger(kv) ? String(kv) : kv.toFixed(1);
        } else {
          lbl.textContent = String(Math.round(val));
        }
        ticksGroup.appendChild(lbl);
      }
    }
  }

  function renderValues() {
    const mode = effectiveMode(appState.getTachometerMode());
    if (mode === 'digital') return;
    rebuildScale(lastMaxRpm);
    const ratio = Math.max(0, Math.min(1.03, lastRpm / Math.max(60, currentScaleMax)));
    const deg = Math.round((START_DEG + ratio * SWEEP_DEG) * 10) / 10;
    if (deg !== lastRenderedDeg) {
      lastRenderedDeg = deg;
      needleLayer.style.transform = `rotate(${deg}deg) translateZ(0)`;
    }

    const redZone = lastOn && lastRpm >= lastMaxRpm * 0.85;
    if (redZone !== lastRedZone) {
      lastRedZone = redZone;
      wrap.classList.toggle('is-redline', redZone);
    }

    if (mode === 'mix') {
      const txt = String(Math.round(lastRpm));
      if (txt !== lastMixTxt) {
        lastMixTxt = txt;
        mixNum.textContent = txt;
      }
    }
  }

  function syncMode(next: TachometerMode = appState.getTachometerMode()) {
    const mode = effectiveMode(next);
    const isAnalog = mode === 'analog' || mode === 'mix';
    pillEl!.classList.toggle('has-analog-tach', isAnalog);
    pillEl!.classList.toggle('is-tach-mix', mode === 'mix');
    if (isAnalog) {
      dockEl?.classList.add('has-analog-dock');
      if (hasDockMain && dockEl && pillEl!.parentElement !== dockEl) {
        dockEl.appendChild(pillEl!);
      }
    } else {
      restoreHomeSlot();
    }
    wrap.hidden = !isAnalog;
    mixReadout.hidden = mode !== 'mix';
    lastRenderedDeg = Number.NaN;
    lastRedZone = null;
    lastMixTxt = '';
    renderValues();
  }

  const unsub = appState.onTachometerModeChange((mode) => syncMode(mode));
  syncMode();

  return {
    update(rpm: number, maxRpm: number, isOn: boolean) {
      lastRpm = Math.max(0, Number(rpm) || 0);
      lastMaxRpm = Math.max(60, Number(maxRpm) || 8000);
      lastOn = Boolean(isOn);
      renderValues();
    },
    syncMode,
    destroy() {
      unsub();
      restoreHomeSlot();
      wrap.remove();
      pillEl.classList.remove('has-analog-tach', 'is-tach-mix');
    },
  };
}
