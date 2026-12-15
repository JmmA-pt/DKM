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

export function getDynoChartPadding(cw: number, ch: number, sidePadding = 40) {
  const compact = cw < 320 || ch < 175;
  return {
    compact,
    padL: compact ? 33 : sidePadding,
    padR: compact ? 33 : sidePadding,
    padT: compact ? 15 : 18,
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
  ctx.fillStyle = 'rgba(248, 113, 113, 0.90)';
  ctx.textAlign = 'right';
  ctx.fillText(powerUnitLabel(sim.unitMode), padL - 5, padT - 4);
  ctx.fillStyle = 'rgba(212, 155, 75, 0.92)';
  ctx.textAlign = 'left';
  ctx.fillText(torqueUnitLabel(sim.unitMode), padL + pw + 5, padT - 4);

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

  ctx.beginPath();
  pts.forEach((p, idx) => {
    const x = xOf(p.rpm);
    const y = yTorque(convertTorque(p.torqueNm, sim.unitMode));
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#d49b4b';
  ctx.lineWidth = compact ? 1.8 : 2.2;
  ctx.stroke();

  ctx.beginPath();
  pts.forEach((p, idx) => {
    const x = xOf(p.rpm);
    const y = yPower(convertPower(p.powerKw, sim.unitMode));
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = compact ? 2.1 : 2.5;
  ctx.stroke();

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
