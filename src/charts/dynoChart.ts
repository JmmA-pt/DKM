import {
  convertPower,
  convertTorque,
  niceAxisMax,
  powerUnitLabel,
  sampleDynoAtRpm,
  torqueUnitLabel,
} from '../physics/units';
import { appState } from '../state/appState';
import type { DynoPoint, UnitMode } from '../types/powertrain';

export interface DynoChartSimState {
  dynoPoints: DynoPoint[];
  peakPowerKw: number;
  peakTorqueNm: number;
  unitMode: UnitMode;
  hoverRpm: number | null;
  on: boolean;
  currentRpm: number;
}

export interface DynoChartOptions {
  showHybridBand?: () => boolean;
  zeroStartsAtZero?: boolean;
  sidePadding?: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

interface DynoDrawInState {
  until: number;
  timer: ReturnType<typeof setTimeout> | null;
  svg: SVGSVGElement | null;
  lastSig: string;
  lastSim: DynoChartSimState | null;
  lastOpts: DynoChartOptions;
}

const drawInMap = new WeakMap<HTMLCanvasElement, DynoDrawInState>();

function buildSvgPathD(coords: Array<[number, number]>): string {
  if (!coords.length) return '';
  let d = `M ${coords[0][0].toFixed(2)} ${coords[0][1].toFixed(2)}`;
  for (let i = 1; i < coords.length; i++) {
    d += ` L ${coords[i][0].toFixed(2)} ${coords[i][1].toFixed(2)}`;
  }
  return d;
}

function clearDynoDrawInSvg(state: DynoDrawInState | undefined) {
  if (!state) return;
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  if (state.svg) {
    state.svg.remove();
    state.svg = null;
  }
  state.lastSig = '';
}

/**
 * Triggers a one-shot SVG stroke-dashoffset draw-in animation for Dyno curves.
 */
export function triggerDynoDrawIn(
  canvas: HTMLCanvasElement | null,
  durationMs = 560
): void {
  if (!canvas || typeof document === 'undefined') return;
  const reduceMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;

  const prev = drawInMap.get(canvas);
  clearDynoDrawInSvg(prev);

  const state: DynoDrawInState = {
    until: performance.now() + durationMs,
    timer: null,
    svg: null,
    lastSig: '',
    lastSim: prev?.lastSim ?? null,
    lastOpts: prev?.lastOpts ?? {},
  };
  state.timer = setTimeout(() => {
    state.timer = null;
    if (state.svg) {
      state.svg.remove();
      state.svg = null;
    }
    state.until = 0;
    if (state.lastSim) {
      drawDynoChart(canvas, state.lastSim, state.lastOpts);
    }
  }, durationMs + 40);

  drawInMap.set(canvas, state);
}

export function getDynoChartPadding(cw: number, ch: number, sidePadding = 40) {
  const compact = cw < 320 || ch < 175;
  return {
    compact,
    padL: compact ? 33 : sidePadding,
    padR: compact ? 33 : sidePadding,
    padT: compact ? 24 : 28,
    padB: compact ? 25 : 34,
  };
}

export function drawDynoChart(
  canvas: HTMLCanvasElement | null,
  sim: DynoChartSimState,
  opts: DynoChartOptions = {}
): void {
  if (!canvas || !canvas.parentElement) return;
  const wrap = canvas.parentElement;
  const rect = wrap.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const perfOn = appState.isPerfEnabled();
  const dpr = Math.min(window.devicePixelRatio || 1, perfOn ? 1 : 1.5);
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

  const { compact, padL, padR, padT, padB } = getDynoChartPadding(
    cw,
    ch,
    opts.sidePadding ?? 40
  );
  const pw = Math.max(40, cw - padL - padR);
  const ph = Math.max(40, ch - padT - padB);
  const pts = sim.dynoPoints;
  if (!pts.length) {
    ctx.restore();
    return;
  }

  const minRpm = pts[0].rpm;
  const maxRpm = pts[pts.length - 1].rpm;
  const peakPDisp = convertPower(sim.peakPowerKw, sim.unitMode);
  const peakTDisp = convertTorque(sim.peakTorqueNm, sim.unitMode);
  const maxPowerAxis = niceAxisMax(peakPDisp);
  const maxTorqueAxis = niceAxisMax(peakTDisp);

  const xOf = (rpm: number) =>
    padL + ((rpm - minRpm) / Math.max(1, maxRpm - minRpm)) * pw;
  const yPower = (p: number) => padT + ph - (p / maxPowerAxis) * ph;
  const yTorque = (t: number) => padT + ph - (t / maxTorqueAxis) * ph;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.font = compact
    ? '600 8.5px "JetBrains Mono", monospace'
    : '600 9.5px "JetBrains Mono", monospace';
  const unitLabelY = compact ? 10 : 12;
  ctx.fillStyle = 'rgba(248, 113, 113, 0.90)';
  ctx.textAlign = 'right';
  ctx.fillText(powerUnitLabel(sim.unitMode), padL - 6, unitLabelY);
  ctx.fillStyle = 'rgba(212, 155, 75, 0.92)';
  ctx.textAlign = 'left';
  ctx.fillText(torqueUnitLabel(sim.unitMode), padL + pw + 6, unitLabelY);

  ctx.font = compact
    ? '600 8.5px "JetBrains Mono", monospace'
    : '600 10px "JetBrains Mono", monospace';
  const rowsY = compact ? 2 : 4;
  for (let g = 0; g <= rowsY; g++) {
    const gy = padT + (ph * g) / rowsY;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + pw, gy);
    ctx.stroke();

    const pVal = Math.round(maxPowerAxis * (1 - g / rowsY));
    const tVal = Math.round(maxTorqueAxis * (1 - g / rowsY));
    ctx.fillStyle = 'rgba(248, 113, 113, 0.82)';
    ctx.textAlign = 'right';
    ctx.fillText(String(pVal), padL - 5, gy + 3);

    ctx.fillStyle = 'rgba(212, 155, 75, 0.85)';
    ctx.textAlign = 'left';
    ctx.fillText(String(tVal), padL + pw + 5, gy + 3);
  }

  const useRawRpmScale = maxRpm < 1000;
  let stepRpm =
    maxRpm > 60000
      ? 20000
      : maxRpm > 32000
        ? 10000
        : maxRpm > 20000
          ? 5000
          : maxRpm > 12000
            ? 4000
            : maxRpm > 7000
              ? 2000
              : maxRpm >= 1000
                ? 1000
                : maxRpm > 400
                  ? 100
                  : maxRpm > 180
                    ? 50
                    : maxRpm > 70
                      ? 25
                      : 10;
  if (compact && pw < 215 && stepRpm < 20000) {
    stepRpm *= 2;
  }
  const firstTick =
    minRpm === 0 ? 0 : Math.max(stepRpm, Math.ceil(minRpm / stepRpm) * stepRpm);
  ctx.fillStyle = '#9ca3af';
  ctx.textAlign = 'center';
  for (let rVal = firstTick; rVal <= maxRpm; rVal += stepRpm) {
    const gx = xOf(rVal);
    ctx.beginPath();
    ctx.moveTo(gx, padT);
    ctx.lineTo(gx, padT + ph);
    ctx.stroke();
    const tickTxt = useRawRpmScale ? String(Math.round(rVal)) : String(Math.round(rVal / 1000));
    ctx.fillText(tickTxt, gx, padT + ph + (compact ? 11 : 13));
  }
  ctx.font = compact
    ? '600 8px "JetBrains Mono", monospace'
    : '600 9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#6b7280';
  const axisLabel = useRawRpmScale ? 'RPM' : compact ? 'RPM ×1k' : 'RPM (×1000)';
  ctx.fillText(axisLabel, padL + pw * 0.5, ch - (compact ? 3 : 4));

  const drawState = drawInMap.get(canvas);
  const drawInActive = Boolean(
    drawState && pts.length >= 2 && performance.now() < drawState.until
  );
  if (drawState) {
    drawState.lastSim = sim;
    drawState.lastOpts = opts;
    if (!drawInActive && drawState.svg) {
      drawState.svg.remove();
      drawState.svg = null;
    }
  }

  const showHybrid = Boolean(opts.showHybridBand && opts.showHybridBand());
  if (showHybrid && pts[0].icePowerKw !== undefined) {
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = xOf(p.rpm);
      const y = yPower(convertPower(p.powerKw, sim.unitMode));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    for (let idx = pts.length - 1; idx >= 0; idx--) {
      const p = pts[idx];
      ctx.lineTo(xOf(p.rpm), yPower(convertPower(p.icePowerKw ?? 0, sim.unitMode)));
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(45, 212, 191, 0.14)';
    ctx.fill();

    if (!drawInActive) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const x = xOf(p.rpm);
        const y = yTorque(convertTorque(p.iceTorqueNm ?? 0, sim.unitMode));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = 'rgba(212, 155, 75, 0.45)';
      ctx.lineWidth = compact ? 1.2 : 1.4;
      ctx.stroke();

      ctx.beginPath();
      pts.forEach((p, idx) => {
        const x = xOf(p.rpm);
        const y = yPower(convertPower(p.icePowerKw ?? 0, sim.unitMode));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.72)';
      ctx.lineWidth = compact ? 1.3 : 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  const gradArea = ctx.createLinearGradient(0, padT, 0, padT + ph);
  gradArea.addColorStop(0, 'rgba(239, 68, 68, 0.24)');
  gradArea.addColorStop(1, 'rgba(239, 68, 68, 0.01)');
  ctx.beginPath();
  pts.forEach((p, idx) => {
    const x = xOf(p.rpm);
    const y = yPower(convertPower(p.powerKw, sim.unitMode));
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xOf(pts[pts.length - 1].rpm), padT + ph);
  ctx.lineTo(xOf(pts[0].rpm), padT + ph);
  ctx.closePath();
  ctx.fillStyle = gradArea;
  ctx.fill();

  const powerCoords: Array<[number, number]> = pts.map((p) => [
    xOf(p.rpm),
    yPower(convertPower(p.powerKw, sim.unitMode)),
  ]);
  const torqueCoords: Array<[number, number]> = pts.map((p) => [
    xOf(p.rpm),
    yTorque(convertTorque(p.torqueNm, sim.unitMode)),
  ]);

  if (drawInActive && drawState && typeof document !== 'undefined') {
    const powerD = buildSvgPathD(powerCoords);
    const torqueD = buildSvgPathD(torqueCoords);
    const icePowerD =
      showHybrid && pts[0].icePowerKw !== undefined
        ? buildSvgPathD(
            pts.map((p) => [xOf(p.rpm), yPower(convertPower(p.icePowerKw ?? 0, sim.unitMode))])
          )
        : '';
    const iceTorqueD =
      showHybrid && pts[0].iceTorqueNm !== undefined
        ? buildSvgPathD(
            pts.map((p) => [xOf(p.rpm), yTorque(convertTorque(p.iceTorqueNm ?? 0, sim.unitMode))])
          )
        : '';
    const sig = `${Math.round(cw)}x${Math.round(ch)}|${powerD}|${torqueD}|${icePowerD}`;
    if (!drawState.svg || drawState.lastSig !== sig) {
      drawState.lastSig = sig;
      let svg = drawState.svg;
      if (!svg) {
        svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'dyno-draw-svg');
        svg.setAttribute('aria-hidden', 'true');
        wrap.appendChild(svg);
        drawState.svg = svg;
      }
      svg.setAttribute('viewBox', `0 0 ${cw} ${ch}`);
      const syncPath = (
        cls: string,
        d: string,
        stroke: string,
        width: number,
        dash?: string
      ) => {
        let pathEl = svg!.querySelector<SVGPathElement>(`path.${cls.split(' ')[0]}`);
        if (!d) {
          pathEl?.remove();
          return;
        }
        if (!pathEl) {
          pathEl = document.createElementNS(SVG_NS, 'path');
          pathEl.setAttribute('class', `dyno-draw-path ${cls}`);
          pathEl.setAttribute('pathLength', '1000');
          svg!.appendChild(pathEl);
        }
        pathEl.setAttribute('d', d);
        pathEl.setAttribute('stroke', stroke);
        pathEl.setAttribute('stroke-width', String(width));
        if (dash) pathEl.setAttribute('data-dash', dash);
      };
      syncPath(
        'dyno-draw-ice-torque',
        iceTorqueD,
        'rgba(212, 155, 75, 0.45)',
        compact ? 1.2 : 1.4
      );
      syncPath(
        'dyno-draw-ice-power',
        icePowerD,
        'rgba(45, 212, 191, 0.72)',
        compact ? 1.3 : 1.6
      );
      syncPath('dyno-draw-torque', torqueD, '#d49b4b', compact ? 1.8 : 2.2);
      syncPath('dyno-draw-power', powerD, '#ef4444', compact ? 2.1 : 2.5);
    }
  } else {
    ctx.beginPath();
    torqueCoords.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#d49b4b';
    ctx.lineWidth = compact ? 1.8 : 2.2;
    ctx.stroke();

    ctx.beginPath();
    powerCoords.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = compact ? 2.1 : 2.5;
    ctx.stroke();
  }

  const activeRpm =
    sim.hoverRpm !== null
      ? sim.hoverRpm
      : sim.on
        ? Math.max(minRpm, sim.currentRpm)
        : null;

  if (activeRpm !== null) {
    const clamped = Math.max(minRpm, Math.min(maxRpm, activeRpm));
    const mx = xOf(clamped);
    const sample = sampleDynoAtRpm(pts, clamped, opts.zeroStartsAtZero ?? true);

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx, padT);
    ctx.lineTo(mx, padT + ph);
    ctx.stroke();
    ctx.restore();

    const py = yPower(convertPower(sample.powerKw, sim.unitMode));
    const ty = yTorque(convertTorque(sample.torqueNm, sim.unitMode));

    ctx.fillStyle = '#d49b4b';
    ctx.beginPath();
    ctx.arc(mx, ty, compact ? 3.3 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#07090d';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(mx, py, compact ? 3.6 : 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#07090d';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.restore();
}

export function bindDynoCanvasHover(
  canvas: HTMLCanvasElement | null,
  sim: DynoChartSimState,
  opts: DynoChartOptions = {}
): void {
  if (!canvas) return;
  const sidePadding = opts.sidePadding ?? 40;
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const pts = sim.dynoPoints;
    if (!pts.length || !rect.width) return;
    const { padL, padR } = getDynoChartPadding(rect.width, rect.height, sidePadding);
    const pw = Math.max(40, rect.width - padL - padR);
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / pw));
    const minRpm = pts[0].rpm;
    const maxRpm = pts[pts.length - 1].rpm;
    sim.hoverRpm = minRpm + (maxRpm - minRpm) * frac;
    drawDynoChart(canvas, sim, opts);
  });
  canvas.addEventListener('pointerleave', () => {
    sim.hoverRpm = null;
    drawDynoChart(canvas, sim, opts);
  });
  if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    new ResizeObserver(() => drawDynoChart(canvas, sim, opts)).observe(canvas.parentElement);
  }
}
