import {
  formatLapTime,
  type TrackGeometry,
  type TrackProfileEstimate,
  type TrackRunState,
} from '../physics/trackSim';
import { appState } from '../state/appState';
import type { AppLang } from '../types/powertrain';

export interface TrackChartOptions {
  lang?: AppLang;
  showCornerNames?: boolean;
}

export function drawTrackChart(
  canvas: HTMLCanvasElement | null,
  geom: TrackGeometry,
  profile: TrackProfileEstimate | null,
  run: TrackRunState | null,
  opts: TrackChartOptions = {}
): void {
  if (!canvas || !canvas.parentElement) return;
  const rect = canvas.parentElement.getBoundingClientRect();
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

  const compact = cw < 300 || ch < 155;
  const padX = compact ? 14 : 18;
  const padY = compact ? 12 : 16;
  const drawW = Math.max(40, cw - padX * 2);
  const drawH = Math.max(40, ch - padY * 2);

  // Subtle blueprint grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  const gridStep = compact ? 24 : 30;
  for (let gx = padX; gx <= cw - padX; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, ch);
    ctx.stroke();
  }
  for (let gy = padY; gy <= ch - padY; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(cw, gy);
    ctx.stroke();
  }

  // One scale for both axes, so the circuit keeps its real shape
  const scale = Math.min(drawW / geom.width, geom.height > 0 ? drawH / geom.height : Infinity);
  const mapX = (rx: number) => cw / 2 + (rx - geom.width / 2) * scale;
  const mapY = (ry: number) => ch / 2 + (ry - geom.height / 2) * scale;
  const samples = geom.samples;
  if (!samples.length) {
    ctx.restore();
    return;
  }

  // Track outer border / kerbs
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  samples.forEach((s, idx) => {
    const x = mapX(s.rx);
    const y = mapY(s.ry);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (!geom.spec.isDragStrip) ctx.closePath();
  const isGravel = geom.spec.gripMultiplier < 0.8;
  ctx.strokeStyle = isGravel ? 'rgba(217, 155, 82, 0.42)' : 'rgba(148, 163, 184, 0.34)';
  ctx.lineWidth = compact ? 7.5 : 9.5;
  ctx.stroke();

  // Track core (gravel earth tint for rally stage vs dark asphalt)
  ctx.strokeStyle = isGravel ? 'rgba(42, 28, 18, 0.94)' : 'rgba(13, 18, 28, 0.96)';
  ctx.lineWidth = compact ? 4.8 : 6.2;
  ctx.stroke();

  if (geom.spec.isDragStrip) {
    // Drag strip staging lane sidelines
    const x0 = mapX(samples[0].rx);
    const x1 = mapX(samples[samples.length - 1].rx);
    const yMid = mapY(samples[0].ry);
    const laneHalf = compact ? 8 : 10;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const dy of [-laneHalf, laneHalf]) {
      ctx.beginPath();
      ctx.moveTo(x0, yMid + dy);
      ctx.lineTo(x1, yMid + dy);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Estimated speed-profile heat centerline (muted cyan -> warm amber)
  if (profile) {
    const vMaxEst = Math.max(30, ...profile.vProfileMs);
    const heatCount = geom.spec.isDragStrip ? samples.length - 1 : samples.length;
    for (let i = 0; i < heatCount; i++) {
      const a = samples[i];
      const b = samples[geom.spec.isDragStrip ? i + 1 : (i + 1) % samples.length];
      const ratio = Math.max(0, Math.min(1, profile.vProfileMs[i] / vMaxEst));
      ctx.beginPath();
      ctx.moveTo(mapX(a.rx), mapY(a.ry));
      ctx.lineTo(mapX(b.rx), mapY(b.ry));
      ctx.strokeStyle =
        ratio > 0.78
          ? 'rgba(56, 189, 248, 0.32)'
          : ratio > 0.48
            ? 'rgba(148, 163, 184, 0.28)'
            : 'rgba(245, 158, 11, 0.34)';
      ctx.lineWidth = compact ? 1.5 : 2.0;
      ctx.stroke();
    }
  }

  // Live colored telemetry trail behind vehicle
  if (run && run.trail.length > 1) {
    for (let i = 1; i < run.trail.length; i++) {
      const p0 = run.trail[i - 1];
      const p1 = run.trail[i];
      // Avoid drawing across start/finish wrap if jumped
      if (Math.hypot(p1.rx - p0.rx, p1.ry - p0.ry) > 0.25) continue;
      ctx.beginPath();
      ctx.moveTo(mapX(p0.rx), mapY(p0.ry));
      ctx.lineTo(mapX(p1.rx), mapY(p1.ry));
      ctx.strokeStyle =
        p1.mode === 'brake'
          ? 'rgba(239, 68, 68, 0.92)'
          : p1.mode === 'accel'
            ? 'rgba(34, 197, 94, 0.90)'
            : 'rgba(245, 158, 11, 0.88)';
      ctx.lineWidth = compact ? 2.4 : 3.0;
      ctx.stroke();
    }
  }

  // Sector split markers (S1 / S2)
  geom.spec.sectorSplits.forEach((splitFrac, sIdx) => {
    const idx = Math.min(samples.length - 1, Math.floor(splitFrac * samples.length));
    const sp = samples[idx];
    const nx = -sp.ty;
    const ny = sp.tx;
    const sx = mapX(sp.rx);
    const sy = mapY(sp.ry);
    ctx.beginPath();
    ctx.moveTo(sx - nx * 5, sy - ny * 5);
    ctx.lineTo(sx + nx * 5, sy + ny * 5);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.font = compact
      ? '700 7.5px "JetBrains Mono", monospace'
      : '700 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(`S${sIdx + 1}`, sx + nx * 11, sy + ny * 11 + 3);
  });

  // Start / Finish checkered marker (both ends on Drag Strip)
  const drawCheckeredGate = (pt: { rx: number; ry: number; tx: number; ty: number }) => {
    const sfX = mapX(pt.rx);
    const sfY = mapY(pt.ry);
    const sfNx = -pt.ty;
    const sfNy = pt.tx;
    ctx.beginPath();
    ctx.moveTo(sfX - sfNx * 6.5, sfY - sfNy * 6.5);
    ctx.lineTo(sfX + sfNx * 6.5, sfY + sfNy * 6.5);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  };
  drawCheckeredGate(samples[0]);
  if (geom.spec.isDragStrip && samples.length > 1) {
    drawCheckeredGate(samples[samples.length - 1]);
  }

  // Key corner labels
  if (opts.showCornerNames !== false) {
    ctx.font = compact
      ? '600 7.5px "JetBrains Mono", monospace'
      : '600 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.68)';
    const labels: Array<{ x: number; y: number; w: number }> = [];
    for (const c of geom.spec.corners) {
      const ci = Math.min(samples.length - 1, Math.max(0, Math.floor(c.frac * samples.length)));
      const cp = samples[ci];
      const cx = mapX(cp.rx);
      const cy = mapY(cp.ry);
      // Beside the track, on the side away from the middle of the map
      const outward = -cp.ty * (cp.rx - geom.width / 2) + cp.tx * (cp.ry - geom.height / 2) < 0 ? -1 : 1;
      const nx = -cp.ty * outward;
      const w = ctx.measureText(c.name).width;
      const gap = compact ? 9 : 11;
      const left = cx + nx * gap - (w * (1 - nx)) / 2;
      const x = Math.max(4, Math.min(cw - w - 4, left));
      const y = Math.max(11, Math.min(ch - 6, cy + cp.tx * outward * gap + 3));
      // A name that would cover another one is left out
      if (labels.some((l) => x < l.x + l.w + 3 && l.x < x + w + 3 && Math.abs(y - l.y) < 9)) continue;
      labels.push({ x, y, w });
      ctx.textAlign = 'left';
      ctx.fillText(c.name, x, y);
    }
  }

  // Animated vehicle position marker
  if (run) {
    const vx = mapX(run.rx);
    const vy = mapY(run.ry);
    const angle = Math.atan2(run.ty, run.tx);
    const isBraking = run.brake > 0.15;
    const dotColor = isBraking ? '#ef4444' : run.running ? '#38bdf8' : '#fbbf24';
    const haloColor = isBraking
      ? 'rgba(239, 68, 68, 0.34)'
      : run.running
        ? 'rgba(56, 189, 248, 0.32)'
        : 'rgba(251, 191, 36, 0.28)';

    ctx.beginPath();
    ctx.arc(vx, vy, compact ? 8.5 : 10.5, 0, Math.PI * 2);
    ctx.fillStyle = haloColor;
    ctx.fill();

    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(angle);
    const sz = compact ? 5.2 : 6.2;
    ctx.beginPath();
    ctx.moveTo(sz * 1.35, 0);
    ctx.lineTo(-sz * 0.9, -sz * 0.85);
    ctx.lineTo(-sz * 0.45, 0);
    ctx.lineTo(-sz * 0.9, sz * 0.85);
    ctx.closePath();
    ctx.fillStyle = dotColor;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    // Compact speed tag next to car
    const speedTag = `${run.speedKmh} km/h`;
    ctx.font = compact
      ? '700 8px "JetBrains Mono", monospace'
      : '700 9px "JetBrains Mono", monospace';
    const tagW = ctx.measureText(speedTag).width + 8;
    const tagX = Math.max(4, Math.min(cw - tagW - 4, vx + 10));
    const tagY = Math.max(14, Math.min(ch - 6, vy - 10));
    ctx.fillStyle = 'rgba(7, 10, 16, 0.86)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(tagX, tagY - 11, tagW, 14, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(speedTag, tagX + 4, tagY - 1);

    // Lap status / complete badge inside corner of mini-screen
    const lang = opts.lang === 'en' ? 'en' : 'pt';
    if (run.lapFinished) {
      const doneTxt =
        run.totalLaps > 1
          ? lang === 'en'
            ? `🏁 ${run.totalLaps} LAPS: ${formatLapTime(run.elapsedSec)}`
            : `🏁 ${run.totalLaps} VOLTAS: ${formatLapTime(run.elapsedSec)}`
          : lang === 'en'
            ? `🏁 LAP: ${formatLapTime(run.elapsedSec)}`
            : `🏁 VOLTA: ${formatLapTime(run.elapsedSec)}`;
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      const bw = ctx.measureText(doneTxt).width + 14;
      const bx = cw - bw - 8;
      const by = 8;
      ctx.fillStyle = 'rgba(6, 78, 59, 0.90)';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 19, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ecfdf5';
      ctx.textAlign = 'left';
      ctx.fillText(doneTxt, bx + 7, by + 13);
    } else if (run.totalLaps > 1) {
      const lapTxt =
        lang === 'en'
          ? `LAP ${run.currentLap} / ${run.totalLaps}`
          : `VOLTA ${run.currentLap} / ${run.totalLaps}`;
      ctx.font = '700 9px "JetBrains Mono", monospace';
      const bw = ctx.measureText(lapTxt).width + 12;
      const bx = cw - bw - 8;
      const by = 8;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.textAlign = 'left';
      ctx.fillText(lapTxt, bx + 6, by + 12);
    }
  }

  ctx.restore();
}
